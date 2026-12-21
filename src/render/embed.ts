/** Data embedded in the page and its safe encoding (research R5, FR-003, FR-016). */
import type { ResultStore } from '../modules/store.js';
import type { ModuleId } from '../data/types.js';
import { localizeLabels } from './labels.js';
import { localizeNotes } from './module-notes.js';
import type { EmbeddedData, ReportLocale } from './types.js';

const isUntrusted = (v: unknown): v is { untrusted: string } =>
    typeof v === 'object' &&
    v !== null &&
    !Array.isArray(v) &&
    Object.keys(v).length === 1 &&
    typeof (v as { untrusted?: unknown }).untrusted === 'string';

/** Replaces every `{ untrusted: s }` with `s`: the page shows it as plain text anyway (FR-018). */
export function unwrapUntrusted(value: unknown): unknown {
    if (isUntrusted(value)) return value.untrusted;
    if (Array.isArray(value)) return value.map(unwrapUntrusted);
    if (typeof value === 'object' && value !== null) {
        return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, unwrapUntrusted(v)]));
    }
    return value;
}

/** Only the keys the layout reads, sorted (data-model.md EmbeddedData), fixed labels in the report language. */
export interface EmbedLanguage {
    locale: ReportLocale;
    /** The module of a run, for its notes. */
    moduleOf: (runId: string) => ModuleId | undefined;
}

export function collectData(dataKeys: readonly string[], store: ResultStore, language?: EmbedLanguage): EmbeddedData {
    const data: EmbeddedData = {};
    for (const key of [...dataKeys].sort()) {
        if (!store.has(key)) continue;
        // Fixed labels first, while scraped labels are still UntrustedText objects (never translated).
        let value = store.get(key);
        if (language) {
            value = localizeLabels(key, value, language.locale);
            if (key.endsWith('.notes'))
                value = localizeNotes(language.moduleOf(key.slice(0, -'.notes'.length)), value, language.locale);
        }
        data[key] = unwrapUntrusted(value);
    }
    return data;
}

/**
 * JSON for a `<script type="application/json">` block: no value can close the block or open a comment,
 * and line separators cannot break older parsers.
 */
export function encodeJsonForScript(value: unknown): string {
    return JSON.stringify(value)
        .replace(/</g, '\\u003c')
        .replace(/>/g, '\\u003e')
        .replace(/&/g, '\\u0026')
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029');
}
