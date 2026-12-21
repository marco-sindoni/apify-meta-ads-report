import { z } from 'zod';
import type { DataProvenance } from '../acquire/types.js';
import type { Composition, UserNote } from '../compose/index.js';
import type { QualityReport } from '../data/types.js';
import type { Catalog } from '../modules/catalog.js';
import type { RenderedReport } from '../render/index.js';
import type { SpendingCap } from './budget.js';
import { OUTPUT } from './constants.js';

/** Summary for agents, version 1 (data-model.md RunSummary): English, data only, no LLM text (principle III). */
export const RunSummarySchema = z.strictObject({
    formatVersion: z.literal(1),
    query: z.string().max(OUTPUT.summaryQuestionMax).nullable(),
    language: z.string(),
    source: z.discriminatedUnion('kind', [
        z.strictObject({ kind: z.literal('advertisers'), urls: z.array(z.string()) }),
        z.strictObject({ kind: z.literal('keyword'), keyword: z.string(), country: z.string() }),
        z.strictObject({ kind: z.literal('dataset'), datasetId: z.string() }),
    ]),
    adsAnalyzed: z.number().int().min(0),
    ads: z.strictObject({
        rowsRead: z.number().int().min(0),
        invalid: z.number().int().min(0),
        political: z.number().int().min(0),
        scraperErrors: z.number().int().min(0),
        duplicates: z.number().int().min(0),
        overLimit: z.number().int().min(0),
    }),
    /** Input pages the scraper could not read (private, missing or misspelled), as given. */
    pagesNotFound: z.array(z.string()),
    limitReduced: z
        .strictObject({
            requested: z.number().int(),
            applied: z.number().int(),
            reason: z.literal('spending-limit'),
        })
        .nullable(),
    modules: z.array(
        z.strictObject({ runId: z.string(), module: z.string(), params: z.record(z.string(), z.unknown()) }),
    ),
    layout: z.enum([
        'llm',
        'llm-corrected',
        'fallback',
        'none',
        'render-fallback',
        // spec 012
        'llm-repaired',
        'llm-corrected-repaired',
        'llm-partial',
    ]),
    /** Repairs by code and statements dropped by the partial fallback (spec 012); absent when none. */
    layoutRepairs: z
        .strictObject({ kinds: z.array(z.string()), droppedStatements: z.number().int().min(0) })
        .optional(),
    keyFindings: z.array(
        z.strictObject({ runId: z.string(), metric: z.string(), label: z.string(), value: z.number() }),
    ),
    topRows: z.array(
        z.strictObject({ runId: z.string(), table: z.string(), rows: z.array(z.record(z.string(), z.unknown())) }),
    ),
    notes: z.array(z.strictObject({ code: z.string(), message: z.string() })),
    reportUrl: z.string(),
    detailsUrl: z.string(),
    generatedAt: z.string(),
    retention: z.string(),
});
export type RunSummary = z.infer<typeof RunSummarySchema>;

export interface SummaryInput {
    question?: string;
    composition: Composition;
    report: RenderedReport;
    provenance: DataProvenance;
    quality: QualityReport;
    adsAnalyzed: number;
    cap: SpendingCap;
    catalog: Catalog;
    urls: { report: string; details: string };
}

/** The source of the ads, as the customer gave it. */
export function outputSource(provenance: DataProvenance): RunSummary['source'] {
    if (provenance.mode === 'dataset') return { kind: 'dataset', datasetId: provenance.datasetId };
    if (provenance.keyword !== undefined) {
        return { kind: 'keyword', keyword: provenance.keyword, country: provenance.country ?? 'ALL' };
    }
    return { kind: 'advertisers', urls: [...(provenance.advertisers ?? [])] };
}

const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/**
 * A table cell for agents: scraped strings cut, `{ code }` lists as codes, `{ untrusted }` unwrapped.
 * Anything else that is not a plain value is dropped.
 */
export function compactValue(value: unknown, max: number = OUTPUT.summaryTextMax): unknown {
    if (value === null || typeof value === 'number' || typeof value === 'boolean') return value;
    if (typeof value === 'string') return cut(value, max);
    if (Array.isArray(value)) {
        return value.map((v) => {
            if (typeof v === 'object' && v !== null && 'code' in v && typeof v.code === 'string') return v.code;
            return compactValue(v, max);
        });
    }
    if (typeof value === 'object' && 'untrusted' in value && typeof value.untrusted === 'string') {
        return cut(value.untrusted, max);
    }
    return null;
}

/** Notes as code and code-written message only: LLM `details` never reach the summary (FR-008). */
export function summaryNotes(notes: readonly UserNote[]): RunSummary['notes'] {
    return notes.map((n) => ({ code: n.code, message: n.message }));
}

function pick(row: unknown, columns: readonly string[]): Record<string, unknown> {
    const record = (typeof row === 'object' && row !== null ? row : {}) as Record<string, unknown>;
    return Object.fromEntries(columns.map((c) => [c, compactValue(record[c] ?? null)]));
}

const bytesOf = (value: unknown) => Buffer.byteLength(JSON.stringify(value), 'utf8');

/** Builds and checks the summary (FR-007–FR-009, research R5). Throws if it does not match its schema. */
export function buildSummary(input: SummaryInput): RunSummary {
    const { composition, provenance, quality, cap, catalog } = input;
    const { store } = composition;

    const keyFindings: RunSummary['keyFindings'] = [];
    const topRows: RunSummary['topRows'] = [];
    for (const run of composition.runs) {
        const declaration = catalog.declaration(run.module);
        for (const { metric, label } of declaration.headline ?? []) {
            const value = store.get(`${run.runId}.metrics.${metric}`);
            if (typeof value === 'number' && Number.isFinite(value)) {
                keyFindings.push({ runId: run.runId, metric, label, value });
            }
        }
        for (const table of declaration.tables) {
            if (!table.summaryColumns) continue;
            const rows = store.get(`${run.runId}.${table.name}`);
            const list = Array.isArray(rows) ? rows : [];
            topRows.push({
                runId: run.runId,
                table: table.name,
                rows: list.slice(0, OUTPUT.summaryTopRows).map((r) => pick(r, table.summaryColumns ?? [])),
            });
        }
    }

    const summary: RunSummary = {
        formatVersion: 1,
        query: input.question ? cut(input.question, OUTPUT.summaryQuestionMax) : null,
        language: input.report.locale.language,
        source: outputSource(provenance),
        adsAnalyzed: input.adsAnalyzed,
        ads: {
            rowsRead: quality.rowsRead,
            invalid: quality.rowsInvalid,
            political: quality.excluded.political,
            scraperErrors: quality.excluded.errors,
            duplicates: quality.excluded.duplicates,
            overLimit: quality.truncatedByLimit,
        },
        pagesNotFound: [...quality.notFoundSources],
        limitReduced:
            cap.kind === 'reduced'
                ? { requested: cap.requested, applied: cap.applied, reason: 'spending-limit' }
                : null,
        modules: composition.runs.map((r) => ({ runId: r.runId, module: r.module, params: r.params })),
        layout: input.report.layoutOrigin,
        ...(composition.layoutRepairs && input.report.layoutOrigin !== 'render-fallback'
            ? { layoutRepairs: composition.layoutRepairs }
            : {}),
        keyFindings,
        topRows,
        notes: summaryNotes(input.report.notes),
        reportUrl: input.urls.report,
        detailsUrl: input.urls.details,
        generatedAt: provenance.acquiredAt,
        retention: OUTPUT.retention,
    };

    // Too big (only with extreme data): drop top rows from the end until it fits.
    while (bytesOf(summary) > OUTPUT.summaryMaxBytes && summary.topRows.some((t) => t.rows.length > 0)) {
        const last = [...summary.topRows].reverse().find((t) => t.rows.length > 0);
        last?.rows.pop();
    }
    return RunSummarySchema.parse(summary);
}

export const summaryBytes = bytesOf;
