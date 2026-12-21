import { FALLBACK_MODEL, PRIMARY_MODEL } from './pricing.js';
import type { LlmClient, LlmErrorKind, LlmRequest, LlmResult } from './types.js';

/** Apify OpenRouter proxy (research R2): billed to the account that runs the actor, through APIFY_TOKEN. */
export const APIFY_OPENROUTER_BASE = 'https://openrouter.apify.actor/api/v1';
/** Direct OpenRouter, for local development with OPENROUTER_API_KEY. */
export const OPENROUTER_BASE = 'https://openrouter.ai/api/v1';

interface ChatResponse {
    model?: string;
    choices?: { message?: { content?: string | null }; finish_reason?: string | null }[];
    usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        cost?: number;
        completion_tokens_details?: { reasoning_tokens?: number };
    };
    error?: { message?: string; metadata?: { raw?: unknown; provider_name?: string } };
}

/**
 * `jsonSchema` is either a complete `{ name, strict, schema }` format (as SELECTION_JSON_SCHEMA) or a bare
 * schema, wrapped as not strict: the select schema has a free `params` object, which strict mode rejects.
 */
function jsonSchemaFormat(request: LlmRequest): object {
    const given = request.jsonSchema as { schema?: unknown };
    return given.schema !== undefined ? given : { name: request.step, strict: false, schema: given };
}

const fail = (errorKind: LlmErrorKind, message: string): LlmResult => ({ ok: false, errorKind, message });

/**
 * LLM client over the OpenAI-compatible chat completions endpoint (contracts/compose.md).
 * Never throws: network, HTTP, timeout, credit and empty answers become an error result (FR-021).
 * Error messages carry status and provider text only, never the request.
 */
export function createOpenRouterClient(
    env: NodeJS.ProcessEnv = process.env,
    fetchFn: typeof fetch = globalThis.fetch,
): LlmClient {
    const direct = env.OPENROUTER_API_KEY;
    const base = direct ? OPENROUTER_BASE : APIFY_OPENROUTER_BASE;
    const token = direct ?? env.APIFY_TOKEN;

    /** One request to one model; the deadline is shared by the primary and the fallback request. */
    async function send(model: string, request: LlmRequest, signal: AbortSignal): Promise<LlmResult> {
        const body = {
            model,
            messages: request.messages,
            max_tokens: request.maxOutputTokens,
            // Reasoning would spend the output budget before the answer (first real runs, spec 006:
            // 1,450 of 1,500 layout tokens went to reasoning and the program was cut).
            reasoning: { enabled: false },
            usage: { include: true },
            ...(request.jsonSchema
                ? { response_format: { type: 'json_schema', json_schema: jsonSchemaFormat(request) } }
                : {}),
        };
        let response: Response;
        try {
            response = await fetchFn(`${base}/chat/completions`, {
                method: 'POST',
                headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
                body: JSON.stringify(body),
                signal,
            });
        } catch (err) {
            if (signal.aborted) return fail('timeout', `No answer within ${request.timeoutMs} ms.`);
            return fail('network', err instanceof Error ? err.message : String(err));
        }
        let parsed: ChatResponse | undefined;
        try {
            parsed = (await response.json()) as ChatResponse;
        } catch {
            parsed = undefined;
        }
        if (!response.ok) {
            // The provider's own reason (e.g. a schema feature it refuses) is in metadata.raw (009 real runs).
            const raw = parsed?.error?.metadata?.raw;
            const reason = [parsed?.error?.message, typeof raw === 'string' ? raw : raw ? JSON.stringify(raw) : '']
                .filter(Boolean)
                .join(' | ');
            const detail = reason ? `: ${reason.slice(0, 400)}` : '';
            return fail(response.status === 402 ? 'credit' : 'http', `HTTP ${response.status}${detail}`);
        }
        const content = parsed?.choices?.[0]?.message?.content;
        const finish = parsed?.choices?.[0]?.finish_reason;
        const reasoning = parsed?.usage?.completion_tokens_details?.reasoning_tokens;
        const diagnostics = {
            ...(typeof finish === 'string' ? { finishReason: finish } : {}),
            ...(typeof reasoning === 'number' ? { reasoningTokens: reasoning } : {}),
        };
        if (typeof content !== 'string' || content.trim() === '') {
            return { ...fail('empty', 'The answer has no content.'), ...diagnostics };
        }
        const usage = parsed?.usage ?? {};
        return {
            ...diagnostics,
            ok: true,
            content,
            model: parsed?.model ?? model,
            inputTokens: usage.prompt_tokens ?? 0,
            outputTokens: usage.completion_tokens ?? 0,
            ...(typeof usage.cost === 'number' ? { cost: usage.cost } : {}),
        };
    }

    return {
        async complete(request: LlmRequest): Promise<LlmResult> {
            if (!token)
                return fail('http', 'No APIFY_TOKEN or OPENROUTER_API_KEY: the language model cannot be called.');
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), request.timeoutMs);
            try {
                // Primary first, alone: with `models: [primary, fallback]` OpenRouter moved every choice of
                // modules to the fallback without saying why (009 real runs). Its refusal is now kept.
                const primary = await send(PRIMARY_MODEL, request, controller.signal);
                if (primary.ok || primary.errorKind === 'timeout' || primary.errorKind === 'credit') return primary;
                const primaryError = `${primary.errorKind}: ${primary.message}`.slice(0, 500);
                const fallback = await send(FALLBACK_MODEL, request, controller.signal);
                return { ...fallback, primaryError };
            } catch (err) {
                if (controller.signal.aborted) return fail('timeout', `No answer within ${request.timeoutMs} ms.`);
                return fail('network', err instanceof Error ? err.message : String(err));
            } finally {
                clearTimeout(timer);
            }
        },
    };
}
