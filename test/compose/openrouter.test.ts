import { describe, expect, it, vi } from 'vitest';
import { createOpenRouterClient } from '../../src/compose/llm/openrouter.js';
import { FALLBACK_MODEL, PRIMARY_MODEL } from '../../src/compose/llm/pricing.js';
import { moduleChoiceJsonSchema } from '../../src/compose/select/schema.js';

const SELECTION_JSON_SCHEMA = moduleChoiceJsonSchema(['longevity']);
import type { LlmRequest } from '../../src/compose/llm/types.js';

const request: LlmRequest = {
    step: 'select',
    messages: [
        { role: 'system', content: 'rules' },
        { role: 'user', content: 'question' },
    ],
    maxOutputTokens: 800,
    timeoutMs: 45_000,
};

const okBody = {
    model: 'anthropic/claude-haiku-5.5',
    choices: [{ message: { role: 'assistant', content: '{"runs": []}' } }],
    usage: { prompt_tokens: 1200, completion_tokens: 80, cost: 0.00016 },
};

function stubFetch(response: Response | (() => Promise<Response>)) {
    return vi.fn<typeof fetch>(async () => (typeof response === 'function' ? response() : response));
}

const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('OpenRouter client (research R2)', () => {
    it('calls the Apify proxy with APIFY_TOKEN and reads content, usage, cost and model', async () => {
        const fetchFn = stubFetch(json(okBody));
        const client = createOpenRouterClient({ APIFY_TOKEN: 'apify-token' }, fetchFn);
        const result = await client.complete(request);
        expect(result).toEqual({
            ok: true,
            content: '{"runs": []}',
            model: 'anthropic/claude-haiku-5.5',
            inputTokens: 1200,
            outputTokens: 80,
            cost: 0.00016,
        });
        const [url, init] = fetchFn.mock.calls[0]!;
        expect(url).toBe('https://openrouter.apify.actor/api/v1/chat/completions');
        expect(new Headers(init?.headers).get('authorization')).toBe('Bearer apify-token');
        const body = JSON.parse(String(init?.body));
        expect(body).toEqual({
            model: PRIMARY_MODEL,
            messages: request.messages,
            max_tokens: 800,
            reasoning: { enabled: false },
            usage: { include: true },
        });
    });

    it('OPENROUTER_API_KEY switches to openrouter.ai', async () => {
        const fetchFn = stubFetch(json(okBody));
        await createOpenRouterClient({ APIFY_TOKEN: 'a', OPENROUTER_API_KEY: 'or-key' }, fetchFn).complete(request);
        const [url, init] = fetchFn.mock.calls[0]!;
        expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
        expect(new Headers(init?.headers).get('authorization')).toBe('Bearer or-key');
    });

    it('asks for structured output only when a JSON schema is given', async () => {
        const fetchFn = stubFetch(json(okBody));
        const schema = { type: 'object' };
        await createOpenRouterClient({ APIFY_TOKEN: 'a' }, fetchFn).complete({ ...request, jsonSchema: schema });
        const body = JSON.parse(String(fetchFn.mock.calls[0]![1]?.body));
        expect(body.response_format).toEqual({
            type: 'json_schema',
            json_schema: { name: 'select', strict: false, schema },
        });
    });

    it('sends the select format as given', async () => {
        const fetchFn = stubFetch(json(okBody));
        await createOpenRouterClient({ APIFY_TOKEN: 'a' }, fetchFn).complete({
            ...request,
            jsonSchema: SELECTION_JSON_SCHEMA,
        });
        const body = JSON.parse(String(fetchFn.mock.calls[0]![1]?.body));
        expect(body.response_format).toEqual({ type: 'json_schema', json_schema: SELECTION_JSON_SCHEMA });
    });

    it('leaves cost undefined when the response has none', async () => {
        const fetchFn = stubFetch(json({ ...okBody, usage: { prompt_tokens: 10, completion_tokens: 2 } }));
        const result = await createOpenRouterClient({ APIFY_TOKEN: 'a' }, fetchFn).complete(request);
        expect(result).toMatchObject({ ok: true, inputTokens: 10, outputTokens: 2 });
        expect(result.ok && 'cost' in result).toBe(false);
    });

    it.each([
        ['402 → credit', () => json({ error: { message: 'Insufficient credits' } }, 402), 'credit'],
        ['500 → http', () => json({ error: { message: 'boom' } }, 500), 'http'],
        ['401 → http', () => json({ error: { message: 'no' } }, 401), 'http'],
        ['no content → empty', () => json({ ...okBody, choices: [{ message: { content: '' } }] }), 'empty'],
        ['no choices → empty', () => json({ model: 'x' }), 'empty'],
        ['invalid JSON → empty', () => new Response('<html>', { status: 200 }), 'empty'],
    ] as const)('maps %s', async (_name, response, kind) => {
        const result = await createOpenRouterClient({ APIFY_TOKEN: 'a' }, stubFetch(response())).complete(request);
        expect(result).toMatchObject({ ok: false, errorKind: kind });
    });

    it('maps a rejected fetch to network', async () => {
        const fetchFn = vi.fn<typeof fetch>(async () => {
            throw new TypeError('fetch failed');
        });
        const result = await createOpenRouterClient({ APIFY_TOKEN: 'a' }, fetchFn).complete(request);
        expect(result).toMatchObject({ ok: false, errorKind: 'network' });
    });

    it('aborts after the timeout and maps it to timeout', async () => {
        const fetchFn = vi.fn<typeof fetch>(
            (_url, init) =>
                new Promise((_resolve, reject) => {
                    init?.signal?.addEventListener('abort', () =>
                        reject(new DOMException('The operation was aborted.', 'AbortError')),
                    );
                }),
        );
        const result = await createOpenRouterClient({ APIFY_TOKEN: 'a' }, fetchFn).complete({
            ...request,
            timeoutMs: 5,
        });
        expect(result).toMatchObject({ ok: false, errorKind: 'timeout' });
    });

    it('without any credential returns an error without calling', async () => {
        const fetchFn = stubFetch(json(okBody));
        const result = await createOpenRouterClient({}, fetchFn).complete(request);
        expect(result).toMatchObject({ ok: false, errorKind: 'http' });
        expect(fetchFn).not.toHaveBeenCalled();
    });

    it('never puts the messages in the error message', async () => {
        const result = await createOpenRouterClient(
            { APIFY_TOKEN: 'a' },
            stubFetch(json({ error: { message: 'bad' } }, 400)),
        ).complete(request);
        expect(result.ok === false && result.message).not.toContain('question');
    });

    it('asks the fallback model only after the primary refused, and keeps the refusal (009 real runs)', async () => {
        const fetchFn = vi
            .fn<typeof fetch>()
            .mockResolvedValueOnce(json({ error: { message: 'No endpoints support response_format' } }, 404))
            .mockResolvedValueOnce(json({ ...okBody, model: FALLBACK_MODEL }));
        const result = await createOpenRouterClient({ APIFY_TOKEN: 'apify-token' }, fetchFn).complete(request);
        expect(result).toMatchObject({
            ok: true,
            model: FALLBACK_MODEL,
            primaryError: 'http: HTTP 404: No endpoints support response_format',
        });
        const models = fetchFn.mock.calls.map(([, init]) => JSON.parse(String(init?.body)).model);
        expect(models).toEqual([PRIMARY_MODEL, FALLBACK_MODEL]);
    });

    it('does not retry on timeout or missing credit', async () => {
        const fetchFn = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ error: { message: 'no credit' } }, 402));
        const result = await createOpenRouterClient({ APIFY_TOKEN: 'apify-token' }, fetchFn).complete(request);
        expect(result).toMatchObject({ ok: false, errorKind: 'credit' });
        expect(fetchFn).toHaveBeenCalledTimes(1);
    });
});

describe('provider reason of a refusal (009 real runs)', () => {
    it('adds metadata.raw to the error message', async () => {
        const fetchFn = vi.fn<typeof fetch>(
            async () =>
                new Response(
                    JSON.stringify({
                        error: {
                            message: 'Provider returned error',
                            metadata: { raw: '{"error":{"message":"output_format: minimum is not supported"}}' },
                        },
                    }),
                    { status: 400 },
                ),
        );
        const result = await createOpenRouterClient({ APIFY_TOKEN: 't' }, fetchFn).complete({
            step: 'select',
            messages: [{ role: 'user', content: 'q' }],
            maxOutputTokens: 10,
            timeoutMs: 1000,
        });
        expect(result).toMatchObject({ ok: false });
        expect(result.ok ? '' : result.primaryError).toContain('minimum is not supported');
    });
});
