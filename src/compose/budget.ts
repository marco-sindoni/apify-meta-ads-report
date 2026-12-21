import { estimateTokens } from '../modules/tokens.js';
import { COMPOSE_CONFIG } from './config.js';
import { estimateCost } from './llm/pricing.js';
import type { LlmClient, LlmErrorKind, LlmMessage, LlmStep } from './llm/types.js';
import type { LlmCall, LlmUsage } from './types.js';

export interface CallLogger {
    info(message: string, data?: Record<string, unknown>): void;
}

export type CallResult =
    | { kind: 'ok'; content: string; index: number; messages: LlmMessage[] }
    | { kind: 'error'; errorKind: LlmErrorKind }
    | { kind: 'too-large' }
    | { kind: 'exhausted' };

export interface CallSpec {
    step: LlmStep;
    /** Module of a `params` request (spec 011). */
    module?: string;
    attempt: 1 | 2;
    /** Messages for each reduction level, from the fullest; the first under the cap is sent (research R10). */
    candidates: LlmMessage[][];
    inputCap: number;
    maxOutputTokens: number;
    jsonSchema?: object;
}

/**
 * Every LLM call of a composition goes through here: at most MAX_LLM_CALLS calls, input cap checked
 * before sending, each call recorded with tokens and cost (FR-019, FR-020, FR-022).
 */
export class CallBudget {
    private readonly calls: LlmCall[] = [];
    private sent = 0;

    constructor(
        private readonly llm: LlmClient,
        private readonly logger?: CallLogger,
        private readonly now: () => number = () => performance.now(),
        private readonly maxCalls: number = COMPOSE_CONFIG.MAX_LLM_CALLS,
    ) {}

    get callsSent(): number {
        return this.sent;
    }

    /** Calls still allowed in this composition (spec 011: the layout keeps LAYOUT_RESERVE of them). */
    remaining(): number {
        return Math.max(0, this.maxCalls - this.sent);
    }

    async call(spec: CallSpec): Promise<CallResult> {
        if (this.sent >= this.maxCalls) return { kind: 'exhausted' };
        const messages = spec.candidates.find((m) => estimateTokens(m) <= spec.inputCap);
        if (!messages) {
            this.record({ ...this.empty(spec), outcome: 'skipped-too-large' });
            return { kind: 'too-large' };
        }
        this.sent += 1;
        // The slot is taken before the call, so calls running in parallel keep their start order (spec 011).
        const slot = this.record(this.empty(spec));
        const started = this.now();
        const result = await this.llm.complete({
            step: spec.step,
            ...(spec.module ? { module: spec.module } : {}),
            messages,
            maxOutputTokens: spec.maxOutputTokens,
            timeoutMs: COMPOSE_CONFIG.CALL_TIMEOUT_MS,
            ...(spec.jsonSchema ? { jsonSchema: spec.jsonSchema } : {}),
        });
        const durationMs = Math.round(this.now() - started);
        if (!result.ok) {
            this.replace(slot, {
                ...this.empty(spec),
                durationMs,
                outcome: 'error',
                errorKind: result.errorKind,
                ...(result.finishReason ? { finishReason: result.finishReason } : {}),
                ...(result.reasoningTokens !== undefined ? { reasoningTokens: result.reasoningTokens } : {}),
                ...(result.primaryError ? { primaryError: result.primaryError } : {}),
            });
            return { kind: 'error', errorKind: result.errorKind };
        }
        const costEstimated = result.cost === undefined;
        const index = this.replace(slot, {
            step: spec.step,
            ...(spec.module ? { module: spec.module } : {}),
            attempt: spec.attempt,
            model: result.model,
            inputTokens: result.inputTokens,
            outputTokens: result.outputTokens,
            cost: result.cost ?? estimateCost(result.model, result.inputTokens, result.outputTokens),
            costEstimated,
            durationMs,
            // Becomes 'accepted' when the caller validates the answer.
            outcome: 'rejected',
            ...(result.finishReason ? { finishReason: result.finishReason } : {}),
            ...(result.reasoningTokens !== undefined ? { reasoningTokens: result.reasoningTokens } : {}),
            ...(result.primaryError ? { primaryError: result.primaryError } : {}),
        });
        return { kind: 'ok', content: result.content, index, messages };
    }

    accept(index: number): void {
        const call = this.calls[index];
        if (call) call.outcome = 'accepted';
    }

    usage(): LlmUsage {
        const calls = this.calls.map((c) => ({ ...c }));
        return {
            calls,
            totalInputTokens: calls.reduce((s, c) => s + c.inputTokens, 0),
            totalOutputTokens: calls.reduce((s, c) => s + c.outputTokens, 0),
            totalCost: calls.reduce((s, c) => s + c.cost, 0),
            costEstimated: calls.some((c) => c.costEstimated && c.outputTokens > 0),
        };
    }

    /** Logs each call once its outcome is final (no question, no scraped text). */
    logCalls(): void {
        for (const call of this.calls) this.logger?.info('LLM call', { ...call });
    }

    private empty(spec: CallSpec): LlmCall {
        return {
            step: spec.step,
            ...(spec.module ? { module: spec.module } : {}),
            attempt: spec.attempt,
            model: '',
            inputTokens: 0,
            outputTokens: 0,
            cost: 0,
            costEstimated: false,
            durationMs: 0,
            outcome: 'error',
        };
    }

    private record(call: LlmCall): number {
        this.calls.push(call);
        return this.calls.length - 1;
    }

    private replace(index: number, call: LlmCall): number {
        this.calls[index] = call;
        return index;
    }
}
