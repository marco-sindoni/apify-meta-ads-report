import type { Catalog } from '../../modules/catalog.js';
import type { ResultStore } from '../../modules/store.js';
import type { NumberFormat } from '../../modules/types.js';

const AGGREGATE_FIELDS = ['key', 'label', 'count'] as const;
const NOTE_FIELDS = ['code', 'message'] as const;

export type DataKind = 'table' | 'aggregate' | 'metrics' | 'notes' | 'params' | 'scalar';

export interface KeyFields {
    kind: DataKind;
    /** Fields that `q.<field>` may read; empty for scalars. */
    fields: readonly string[];
}

function splitKey(key: string, store: ResultStore): { runId: string; rest: string } | undefined {
    const dot = key.indexOf('.');
    if (dot < 0) return undefined;
    const runId = key.slice(0, dot);
    return store.hasRun(runId) ? { runId, rest: key.slice(dot + 1) } : undefined;
}

/**
 * Fields readable from the result of `Query("get_report_data", {key})` (spec 005, research R6): declared
 * table columns, `key`/`label`/`count` for aggregates, metric names, `code`/`message` for notes, param names.
 * Undefined for keys that do not exist.
 */
export function availableFields(key: string, store: ResultStore, catalog: Catalog): KeyFields | undefined {
    if (!store.has(key)) return undefined;
    const parts = splitKey(key, store);
    if (!parts) return undefined;
    const { runId, rest } = parts;
    const declaration = catalog.declaration(store.composerPackage(runId).module);
    const table = declaration.tables.find((t) => t.name === rest);
    if (table?.internal) return undefined; // only for places.json (spec 007)
    if (table) return { kind: 'table', fields: table.columns.map((c) => c.name) };
    if (declaration.aggregates.includes(rest)) return { kind: 'aggregate', fields: AGGREGATE_FIELDS };
    if (rest === 'metrics') {
        return { kind: 'metrics', fields: Object.keys((store.get(key) as Record<string, unknown>) ?? {}) };
    }
    if (rest === 'notes') return { kind: 'notes', fields: NOTE_FIELDS };
    if (rest === 'params') {
        return { kind: 'params', fields: Object.keys((store.get(key) as Record<string, unknown>) ?? {}) };
    }
    return { kind: 'scalar', fields: [] };
}

/** Declared format of a table column or an aggregate count, if numeric (research R3). */
export function columnFormat(
    key: string,
    field: string,
    store: ResultStore,
    catalog: Catalog,
): NumberFormat | undefined {
    const parts = splitKey(key, store);
    if (!parts) return undefined;
    const declaration = catalog.declaration(store.composerPackage(parts.runId).module);
    const table = declaration.tables.find((t) => t.name === parts.rest);
    if (table?.internal) return undefined;
    if (table) return table.columns.find((c) => c.name === field)?.format;
    if (declaration.aggregates.includes(parts.rest) && field === 'count') return 'count';
    if (parts.rest === 'metrics') return declaration.metrics.find((m) => m.name === field)?.format ?? 'decimal';
    return undefined;
}

/** Declared format of a placeholder key `<run>.metrics.<name>` or `<run>.params.<name>`. */
export function placeholderFormat(key: string, store: ResultStore, catalog: Catalog): NumberFormat {
    const parts = splitKey(key, store);
    if (!parts) return 'decimal';
    const declaration = catalog.declaration(store.composerPackage(parts.runId).module);
    if (parts.rest.startsWith('metrics.')) {
        const name = parts.rest.slice('metrics.'.length);
        return declaration.metrics.find((m) => m.name === name)?.format ?? 'decimal';
    }
    const value = store.get(key);
    return typeof value === 'number' && Number.isInteger(value) ? 'count' : 'decimal';
}
