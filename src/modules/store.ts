import type { ModuleId } from '../data/types.js';
import type { AggregateRow, ModuleResult, Note } from './types.js';

/** What the composer gets from one run: no tables, scraped text as UntrustedText. */
export interface ComposerPackage {
    runId: string;
    module: ModuleId;
    selection: readonly unknown[];
    /** Rows with a scraped label have no `key`: it would be the same text, without the untrusted mark. */
    aggregates: Record<string, readonly (Omit<AggregateRow, 'key'> & { key?: string })[]>;
    metrics: Record<string, number>;
    notes: readonly Note[];
}

export interface ResultStore {
    /**
     * Adds a run's result under stable keys (research R6). The catalog calls it with the effective params,
     * which become `<runId>.params` and `<runId>.params.<name>` (spec 004, research R8).
     */
    add(runId: string, module: ModuleId, result: ModuleResult, params?: Record<string, unknown>): void;
    hasRun(runId: string): boolean;
    runIds(): string[];
    /** True when a data or metric key exists (FR-008, O9). */
    has(key: string): boolean;
    /** What get_report_data(key) will serve (O8). */
    get(key: string): unknown;
    keys(): string[];
    /** Keys whose value is a finite number (metrics and numeric params): the allowed placeholders (spec 004). */
    numericKeys(): string[];
    /** Effective params of a run (spec 004). */
    params(runId: string): Record<string, unknown>;
    composerPackage(runId: string): ComposerPackage;
}

/**
 * Keys: `<runId>.<table>`, `<runId>.<aggregate>`, `<runId>.metrics`, `<runId>.metrics.<name>`, `<runId>.notes`,
 * `<runId>.params`, `<runId>.params.<name>`.
 */
const isPlainObject = (v: unknown): v is Record<string, unknown> =>
    typeof v === 'object' && v !== null && !Array.isArray(v);

export function createResultStore(): ResultStore {
    const data = new Map<string, unknown>();
    const runs = new Map<string, { module: ModuleId; result: ModuleResult; params: Record<string, unknown> }>();

    return {
        add(runId, module, result, params = {}) {
            if (runs.has(runId)) throw new Error(`Run "${runId}" already exists`);
            runs.set(runId, { module, result, params });
            for (const [name, rows] of Object.entries(result.tables)) data.set(`${runId}.${name}`, rows);
            for (const [name, rows] of Object.entries(result.aggregates)) data.set(`${runId}.${name}`, rows);
            data.set(`${runId}.metrics`, result.metrics);
            for (const [name, value] of Object.entries(result.metrics)) data.set(`${runId}.metrics.${name}`, value);
            data.set(`${runId}.notes`, result.notes);
            data.set(`${runId}.params`, params);
            for (const [name, value] of Object.entries(params)) {
                data.set(`${runId}.params.${name}`, value);
                // Fields of an object setting, e.g. explore.params.rating.below (spec 009).
                if (isPlainObject(value)) {
                    for (const [field, v] of Object.entries(value)) data.set(`${runId}.params.${name}.${field}`, v);
                }
            }
        },
        hasRun: (runId) => runs.has(runId),
        runIds: () => [...runs.keys()],
        has: (key) => data.has(key),
        get: (key) => data.get(key),
        keys: () => [...data.keys()],
        numericKeys: () =>
            [...data.entries()]
                .filter(([, value]) => typeof value === 'number' && Number.isFinite(value))
                .map(([key]) => key),
        params(runId) {
            const run = runs.get(runId);
            if (!run) throw new Error(`Unknown run "${runId}"`);
            return run.params;
        },
        composerPackage(runId) {
            const run = runs.get(runId);
            if (!run) throw new Error(`Unknown run "${runId}"`);
            const { selection, aggregates, metrics, notes } = run.result;
            const marked = Object.fromEntries(
                Object.entries(aggregates).map(([name, rows]) => [
                    name,
                    rows.map(({ key, ...row }) => (typeof row.label === 'string' ? { key, ...row } : row)),
                ]),
            );
            return { runId, module: run.module, selection, aggregates: marked, metrics, notes };
        },
    };
}
