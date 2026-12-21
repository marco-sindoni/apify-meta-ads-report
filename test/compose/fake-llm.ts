import type { LlmClient, LlmRequest, LlmResult } from '../../src/compose/llm/types.js';

export type Scripted =
    | string
    | { content: string; inputTokens?: number; outputTokens?: number; cost?: number; model?: string }
    | { error: 'network' | 'http' | 'timeout' | 'empty' | 'credit' };

interface PendingRun {
    module: string;
    params?: object;
}

/** A scripted answer in the one-step shape { runs: [{ module, params?, as? }], ... }, if it is one. */
function oneStepAnswer(text: string): { runs: PendingRun[]; rest: Record<string, unknown> } | undefined {
    let parsed: unknown;
    try {
        parsed = JSON.parse(text);
    } catch {
        return undefined;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined;
    const { runs, ...rest } = parsed as { runs?: unknown };
    if (!Array.isArray(runs)) return undefined;
    if (runs.some((r) => !r || typeof r !== 'object' || 'part' in r || typeof (r as PendingRun).module !== 'string'))
        return undefined;
    return { runs: runs as PendingRun[], rest };
}

const contentOf = (s: Scripted): string | undefined =>
    typeof s === 'string' ? s : 'content' in s ? s.content : undefined;

const withContent = (s: Scripted, content: string): Scripted =>
    typeof s === 'string' ? content : 'content' in s ? { ...s, content } : s;

/**
 * LLM simulated with scripted answers; records every request (FR-026).
 *
 * Two-step choice (spec 011): a scripted answer in the one-step shape (`selection(...)`, modules with their
 * settings) answers a `select` request with its modules only, and keeps the settings for the `params` requests
 * that follow, matched by module in order. A `params` request with no kept settings takes the next scripted
 * answer: a one-step answer gives its settings for that module, anything else is returned as it is.
 */
export class FakeLlm implements LlmClient {
    readonly requests: LlmRequest[] = [];
    private readonly script: Scripted[];
    private pending: PendingRun[] = [];

    constructor(script: Scripted[] = []) {
        this.script = [...script];
    }

    async complete(request: LlmRequest): Promise<LlmResult> {
        this.requests.push(structuredClone(request));
        const next = this.nextFor(request);
        if (next === undefined) throw new Error(`FakeLlm: unexpected call #${this.requests.length} (${request.step})`);
        return this.answer(next);
    }

    private nextFor(request: LlmRequest): Scripted | undefined {
        if (request.step === 'params') {
            const kept = this.takePending(request.module);
            if (kept) return kept;
            const next = this.script.shift();
            const text = next === undefined ? undefined : contentOf(next);
            const oneStep = text === undefined ? undefined : oneStepAnswer(text);
            if (!next || !oneStep) return next;
            this.pending = oneStep.runs;
            return withContent(next, JSON.stringify(this.takePendingParams(request.module) ?? {}));
        }
        const next = this.script.shift();
        if (request.step !== 'select' || next === undefined) return next;
        this.pending = [];
        const text = contentOf(next);
        const oneStep = text === undefined ? undefined : oneStepAnswer(text);
        if (!oneStep) return next;
        this.pending = oneStep.runs;
        const runs = oneStep.runs.map((r) => ({ module: r.module, part: r.module }));
        return withContent(next, JSON.stringify({ ...oneStep.rest, runs }));
    }

    private takePendingParams(module: string | undefined): object | undefined {
        const at = this.pending.findIndex((r) => r.module === module);
        if (at < 0) return undefined;
        const [run] = this.pending.splice(at, 1);
        return run!.params ?? {};
    }

    private takePending(module: string | undefined): Scripted | undefined {
        const params = this.takePendingParams(module);
        return params === undefined ? undefined : JSON.stringify(params);
    }

    private answer(next: Scripted): LlmResult {
        if (typeof next === 'string') {
            return { ok: true, content: next, model: 'fake/model', inputTokens: 1000, outputTokens: 100, cost: 0.0002 };
        }
        if ('error' in next) return { ok: false, errorKind: next.error, message: `simulated ${next.error}` };
        return {
            ok: true,
            content: next.content,
            model: next.model ?? 'fake/model',
            inputTokens: next.inputTokens ?? 1000,
            outputTokens: next.outputTokens ?? 100,
            ...(next.cost === undefined ? {} : { cost: next.cost }),
        };
    }

    steps(): string[] {
        return this.requests.map((r) => r.step);
    }

    get remaining(): number {
        return this.script.length;
    }
}

/** JSON answer of the select step. */
export const selection = (
    runs: { module: string; params?: object; as?: string }[],
    language = 'en',
    uncovered: { part: string; reason: string }[] = [],
): string => JSON.stringify({ runs: runs.map((r) => ({ params: {}, ...r })), language, uncovered });
