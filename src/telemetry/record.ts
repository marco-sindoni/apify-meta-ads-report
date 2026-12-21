import { z } from 'zod';
import { INPUT_LIMITS, requestedAds } from '../input.js';
import { redact, redactDeep } from './redact.js';
import type { RunTrace } from './trace.js';

/** Upper bound of one record; over it settings and LLM calls are cut (data-model.md). */
export const TELEMETRY_RECORD_MAX_BYTES = 16_000;

const stage = z.enum(['input', 'spending-limit', 'acquire', 'validate', 'compose', 'render', 'deliver', 'done']);

const llmCall = z.strictObject({
    step: z.string(),
    module: z.string().optional(),
    attempt: z.number().int(),
    model: z.string(),
    inputTokens: z.number(),
    outputTokens: z.number(),
    cost: z.number(),
    costEstimated: z.boolean(),
    durationMs: z.number(),
    outcome: z.string(),
    errorKind: z.string().optional(),
    finishReason: z.string().optional(),
});

/**
 * One anonymous record per run (spec 013, data-model.md TelemetryRecord v1). English, machine-read. Never: ids of
 * the run, the user or the storages, links, scraped ad data, LLM-written text, error messages, secrets (FR-004).
 */
export const TelemetryRecordSchema = z.strictObject({
    formatVersion: z.literal(1),
    actorVersion: z.string(),
    finishedAt: z.string(),
    durationMs: z.number().int().min(0),
    timingsMs: z.record(z.string(), z.number()),
    outcome: z.enum(['delivered', 'rejected', 'failed']),
    stage,
    code: z.string().nullable(),
    errorName: z.string().nullable(),
    operatorRun: z.boolean(),
    question: z.string().nullable(),
    language: z.string().nullable(),
    source: z
        .discriminatedUnion('mode', [
            // Pages are counted, never named (FR-022).
            z.strictObject({ mode: z.literal('advertisers'), pages: z.number().int() }),
            z.strictObject({ mode: z.literal('keyword'), keyword: z.string(), country: z.string() }),
            z.strictObject({ mode: z.literal('dataset') }),
        ])
        .nullable(),
    ads: z
        .strictObject({
            requested: z.number().int(),
            analyzed: z.number().int().nullable(),
            rowsRead: z.number().int().nullable(),
            invalid: z.number().int().nullable(),
            political: z.number().int().nullable(),
            scraperErrors: z.number().int().nullable(),
            duplicates: z.number().int().nullable(),
            overLimit: z.number().int().nullable(),
        })
        .nullable(),
    activeStatus: z.string().nullable(),
    limitReduced: z.strictObject({ requested: z.number().int(), applied: z.number().int() }).nullable(),
    modules: z.array(
        z.strictObject({ module: z.string(), source: z.string(), params: z.record(z.string(), z.unknown()) }),
    ),
    refusedModules: z.array(z.strictObject({ module: z.string(), code: z.string() })),
    uncoveredParts: z.array(z.string()),
    selection: z.string().nullable(),
    layout: z.string().nullable(),
    layoutRejections: z.array(z.strictObject({ attempt: z.number().int(), codes: z.array(z.string()) })),
    notes: z.array(z.string()),
    llm: z.strictObject({
        calls: z.array(llmCall),
        totalCost: z.number(),
        totalInputTokens: z.number(),
        totalOutputTokens: z.number(),
    }),
    charged: z.record(z.string(), z.number()),
    reportBytes: z.number().int().nullable(),
    truncated: z.boolean(),
});
export type TelemetryRecord = z.infer<typeof TelemetryRecordSchema>;

export interface RecordContext {
    env: Record<string, string | undefined>;
    operatorUserId?: string;
    now: Date;
    /** An exception that ended the run outside the known failures. Only its class name is kept. */
    error?: unknown;
}

/** `<prefix>-YYYY-MM`, UTC month (research R3). */
export function datasetName(prefix: string, at: Date): string {
    return `${prefix}-${at.getUTCFullYear()}-${String(at.getUTCMonth() + 1).padStart(2, '0')}`;
}

const bytesOf = (value: unknown) => Buffer.byteLength(JSON.stringify(value), 'utf8');

function errorName(error: unknown): string {
    const name = error instanceof Error ? error.name : typeof error;
    return /^[A-Za-z][\w.]{0,60}$/.test(name) ? name : 'Error';
}

function outcomeOf(trace: RunTrace, error: unknown): Pick<TelemetryRecord, 'outcome' | 'stage' | 'code' | 'errorName'> {
    if (error !== undefined) {
        return { outcome: 'failed', stage: trace.stage, code: 'unexpected-error', errorName: errorName(error) };
    }
    if (trace.failure) {
        return { outcome: trace.failure.kind, stage: trace.stage, code: trace.failure.code, errorName: null };
    }
    if (trace.stage === 'done') return { outcome: 'delivered', stage: 'done', code: null, errorName: null };
    // Ended without a known outcome (should not happen): recorded as a fault where it stopped.
    return { outcome: 'failed', stage: trace.stage, code: 'incomplete', errorName: null };
}

function sourceOf(trace: RunTrace): TelemetryRecord['source'] {
    const input = trace.input;
    if (!input) return null;
    if (input.datasetId) return { mode: 'dataset' };
    if (input.advertisers?.length) return { mode: 'advertisers', pages: input.advertisers.length };
    return { mode: 'keyword', keyword: redact(input.keyword ?? ''), country: input.country };
}

function adsOf(trace: RunTrace): TelemetryRecord['ads'] {
    if (!trace.input) return null;
    const q = trace.quality;
    return {
        requested: trace.input.datasetId ? INPUT_LIMITS.datasetMaxAds : requestedAds(trace.input),
        analyzed: trace.adsAnalyzed ?? null,
        rowsRead: q?.rowsRead ?? null,
        invalid: q?.rowsInvalid ?? null,
        political: q?.excluded.political ?? null,
        scraperErrors: q?.excluded.errors ?? null,
        duplicates: q?.excluded.duplicates ?? null,
        overLimit: q?.truncatedByLimit ?? null,
    };
}

const withoutNames = (params: Record<string, unknown>) =>
    Array.isArray(params.advertisers) ? { ...params, advertisers: params.advertisers.length } : params;

const asParams = (value: unknown): Record<string, unknown> => (redactDeep(value) ?? {}) as Record<string, unknown>;

/** Builds and checks the record of a run (spec 013 FR-003–FR-006). Pure: no clock, no environment of its own. */
export function buildTelemetryRecord(trace: RunTrace, ctx: RecordContext): TelemetryRecord {
    const composition = trace.composition;
    const report = trace.report;
    const usage = composition?.usage;
    const question = trace.input?.question ?? trace.rawQuestion;
    const runUser = ctx.env.APIFY_USER_ID?.trim();
    const record: TelemetryRecord = {
        formatVersion: 1,
        actorVersion: ctx.env.ACTOR_BUILD_NUMBER?.trim() || 'local',
        finishedAt: ctx.now.toISOString(),
        durationMs: Math.max(0, Math.round(ctx.now.getTime() - trace.startedAt)),
        timingsMs: Object.fromEntries(
            Object.entries(trace.timings ?? {}).filter((e): e is [string, number] => typeof e[1] === 'number'),
        ),
        ...outcomeOf(trace, ctx.error),
        operatorRun: !!ctx.operatorUserId && !!runUser && runUser === ctx.operatorUserId,
        question: question ? redact(question) : null,
        language: report?.locale.language ?? composition?.language ?? null,
        source: sourceOf(trace),
        ads: adsOf(trace),
        activeStatus: trace.input?.activeStatus ?? null,
        limitReduced:
            trace.cap?.kind === 'reduced' ? { requested: trace.cap.requested, applied: trace.cap.applied } : null,
        modules: (composition?.runs ?? []).map((r) => ({
            module: r.module,
            source: r.source,
            // Page names are scraped data: only how many were chosen.
            params: asParams(withoutNames(r.params)),
        })),
        refusedModules: (composition?.refusedRuns ?? []).map((r) => ({ module: r.module, code: r.code })),
        uncoveredParts: (composition?.uncoveredParts ?? []).map((p) => redact(p)),
        selection: composition?.origin.selection ?? null,
        layout: report?.layoutOrigin ?? composition?.origin.layout ?? null,
        layoutRejections: (composition?.layoutRejections ?? []).map((r) => ({
            attempt: r.attempt,
            codes: [...r.codes],
        })),
        notes: (report?.notes ?? composition?.notes ?? []).map((n) => n.code),
        llm: {
            calls: (usage?.calls ?? []).map((c) => ({
                step: c.step,
                ...(c.module ? { module: c.module } : {}),
                attempt: c.attempt,
                model: c.model,
                inputTokens: c.inputTokens,
                outputTokens: c.outputTokens,
                cost: c.cost,
                costEstimated: c.costEstimated,
                durationMs: c.durationMs,
                outcome: c.outcome,
                ...(c.errorKind ? { errorKind: c.errorKind } : {}),
                ...(c.finishReason ? { finishReason: c.finishReason } : {}),
            })),
            totalCost: usage?.totalCost ?? 0,
            totalInputTokens: usage?.totalInputTokens ?? 0,
            totalOutputTokens: usage?.totalOutputTokens ?? 0,
        },
        charged: { ...(trace.charged ?? {}) },
        reportBytes: report?.bytes ?? null,
        truncated: false,
    };
    return TelemetryRecordSchema.parse(fitRecord(record));
}

/** Over the size cap: settings first, then LLM calls (totals stay). */
function fitRecord(record: TelemetryRecord): TelemetryRecord {
    if (bytesOf(record) <= TELEMETRY_RECORD_MAX_BYTES) return record;
    const out: TelemetryRecord = {
        ...record,
        truncated: true,
        modules: record.modules.map((m) => ({ ...m, params: {} })),
    };
    if (bytesOf(out) <= TELEMETRY_RECORD_MAX_BYTES) return out;
    out.llm = { ...out.llm, calls: [] };
    if (bytesOf(out) <= TELEMETRY_RECORD_MAX_BYTES) return out;
    out.uncoveredParts = [];
    out.question = out.question ? out.question.slice(0, 200) : null;
    return out;
}
