import type { Catalog } from '../../modules/catalog.js';
import type { ResultStore } from '../../modules/store.js';
import { ZONE_BOUNDS_COLUMNS } from '../../modules/types.js';
import { DATA_TOOL } from '../config.js';
import type { ModuleId } from '../../data/types.js';
import type { ExecutedRun } from '../types.js';
import { FALLBACK_TEXTS, type FallbackTexts } from './fallback-texts.js';

const MAX_TABLE_COLUMNS = 8;

/** Fallback texts for a report language: Italian or English (any other language). */
export function fallbackTexts(language: string): FallbackTexts {
    return language.toLowerCase().startsWith('it') ? FALLBACK_TEXTS.it : FALLBACK_TEXTS.en;
}

/**
 * Standard texts for the repairs of spec 012, only in a language that has them (Italian, English): a repair never
 * puts English text in a report in another language (Marco's rule, 2026-12-19).
 */
function standardTextsFor(language: string): { texts: FallbackTexts; english: boolean } | undefined {
    const primary = language.toLowerCase().split(/[-_]/)[0];
    if (primary === 'it') return { texts: FALLBACK_TEXTS.it, english: false };
    if (primary === 'en') return { texts: FALLBACK_TEXTS.en, english: true };
    return undefined;
}

/** Standard title of a module in the report language, or undefined. */
export function standardModuleTitle(module: ModuleId, language: string, catalog: Catalog): string | undefined {
    const t = standardTextsFor(language);
    if (!t) return undefined;
    return t.texts.modules?.[module]?.title ?? (t.english ? catalog.declaration(module).title : undefined);
}

/** Standard label of a table column or aggregate field in the report language, or undefined. */
export function standardColumnLabel(module: ModuleId, column: string, language: string): string | undefined {
    const t = standardTextsFor(language);
    if (!t) return undefined;
    return t.texts.modules?.[module]?.columns[column] ?? (t.english ? humanize(column) : undefined);
}

/** "reviewsCount" → "Reviews count", "byGap" → "By gap". */
export function humanize(name: string): string {
    const words = name.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
    return words.charAt(0).toUpperCase() + words.slice(1);
}

const str = (text: string) => JSON.stringify(text);
const query = (key: string, empty: '[]' | '{}') => `Query(${str(DATA_TOOL)}, {key: ${str(key)}}, ${empty})`;

/**
 * Layout built by code from the module declarations only (FR-017, research R9): for each run a card with
 * the headline metrics as placeholders, a bar chart per non-empty aggregate, the declared tables and the notes.
 * Deterministic; fixed texts in the report language without digits; passes validateLayout by construction (tested).
 */
export function buildFallbackLayout(
    runs: readonly ExecutedRun[],
    store: ResultStore,
    catalog: Catalog,
    language = 'en',
    /** Prefix of the identifiers, for sections added to a layout of the LLM (spec 012, research R7). */
    idPrefix = 'r',
): string {
    const lines: string[] = [];
    const sections: string[] = [];
    const t = fallbackTexts(language);

    runs.forEach((run, i) => {
        const declaration = catalog.declaration(run.module);
        const m = t.modules?.[run.module];
        const tableTitle = (name: string) => m?.tables[name] ?? humanize(name === 'all' ? 'details' : name);
        const columnLabel = (name: string) => m?.columns[name] ?? humanize(name);
        const id = `${idPrefix}${String.fromCharCode(97 + i)}`; // ra, rb, … (identifiers without digits)
        const parts: string[] = [];
        const sameModuleBefore = runs.slice(0, i).filter((r) => r.module === run.module).length;
        const moduleTitle = m?.title ?? declaration.title;
        const title =
            sameModuleBefore === 0
                ? moduleTitle
                : t.view
                      .replace('{title}', moduleTitle)
                      .replace('{ordinal}', t.ordinals[sameModuleBefore] ?? t.another);
        lines.push(`${id}Head = CardHeader(${str(title)})`);
        parts.push(`${id}Head`);

        const headline = (declaration.headline ?? []).filter((h) => store.has(`${run.runId}.metrics.${h.metric}`));
        if (headline.length > 0) {
            const kpis = headline.map((h, k) => {
                const name = `${id}Kpi${String.fromCharCode(65 + k)}`;
                lines.push(
                    `${name} = Card([TextContent(${str(m?.headline[h.metric] ?? h.label)}, "small"), TextContent(${str(`{{${run.runId}.metrics.${h.metric}}}`)}, "large-heavy")], "sunk")`,
                );
                return name;
            });
            lines.push(`${id}Kpis = Stack([${kpis.join(', ')}], "row", "m", "stretch", "start", true)`);
            parts.push(`${id}Kpis`);
        }

        declaration.aggregates.forEach((aggregate, k) => {
            const key = `${run.runId}.${aggregate}`;
            const rows = store.get(key);
            if (!Array.isArray(rows) || rows.length === 0) return;
            const q = `${id}Agg${String.fromCharCode(65 + k)}Data`;
            const card = `${id}Agg${String.fromCharCode(65 + k)}`;
            lines.push(`${q} = ${query(key, '[]')}`);
            lines.push(
                `${card} = Card([CardHeader(${str(m?.aggregates[aggregate] ?? humanize(aggregate))}), HorizontalBarChart(${q}.label, [Series(${str(t.places)}, ${q}.count)])])`,
            );
            parts.push(card);
        });

        declaration.tables.forEach((table, k) => {
            if (table.internal) return;
            const key = `${run.runId}.${table.name}`;
            const tableRows = store.get(key);
            if (table.emptyByDesign && (!Array.isArray(tableRows) || tableRows.length === 0)) return;
            const q = `${id}Table${String.fromCharCode(65 + k)}Data`;
            const card = `${id}Table${String.fromCharCode(65 + k)}`;
            // A week table is shown only as a WeekGrid (spec 008): its 168 rows are not useful as a table.
            if (table.weekValue !== undefined) {
                lines.push(`${q} = ${query(key, '[]')}`);
                lines.push(
                    `${card} = Card([CardHeader(${str(tableTitle(table.name))}), WeekGrid(${q}, ${str(table.weekValue)})])`,
                );
                parts.push(card);
                return;
            }
            const columns = table.columns
                .slice(0, MAX_TABLE_COLUMNS)
                .map((c) => `Col(${str(columnLabel(c.name))}, ${q}.${c.name})`)
                .join(', ');
            lines.push(`${q} = ${query(key, '[]')}`);
            lines.push(`${card} = Card([CardHeader(${str(tableTitle(table.name))}), Table([${columns}])])`);
            parts.push(card);
            // A zone map for zone tables (spec 007), otherwise a map for every table with coordinates (spec 005).
            const names = table.columns.map((c) => c.name);
            const zones = ZONE_BOUNDS_COLUMNS.every((c) => names.includes(c));
            if (zones && table.zoneValue !== undefined) {
                const mapCard = `${id}Map${String.fromCharCode(65 + k)}`;
                lines.push(`${mapCard} = Card([CardHeader(${str(t.map)}), ZoneMap(${q}, ${str(table.zoneValue)})])`);
                parts.push(mapCard);
            } else if (!zones && names.includes('lat') && names.includes('lng')) {
                const mapCard = `${id}Map${String.fromCharCode(65 + k)}`;
                lines.push(`${mapCard} = Card([CardHeader(${str(t.map)}), PlaceMap(${q})])`);
                parts.push(mapCard);
            }
        });

        const notes = store.get(`${run.runId}.notes`);
        if (Array.isArray(notes) && notes.length > 0) {
            lines.push(`${id}NotesData = ${query(`${run.runId}.notes`, '[]')}`);
            lines.push(
                `${id}Notes = Card([CardHeader(${str(t.notes)}), Table([Col(${str(t.note)}, ${id}NotesData.message)])])`,
            );
            parts.push(`${id}Notes`);
        }

        lines.push(`${id} = Card([${parts.join(', ')}])`);
        sections.push(id);
    });

    return [`root = Stack([${sections.join(', ')}])`, ...lines].join('\n');
}

/**
 * The standard section of one run, to add to a layout of the LLM that lost every view of that run (spec 012, R7):
 * its statements and the id of its card. Identifiers start with `prefix`, so they never clash with the LLM's.
 */
export function fallbackSection(
    run: ExecutedRun,
    store: ResultStore,
    catalog: Catalog,
    language: string,
    prefix: string,
): { id: string; statements: string[] } {
    const lines = buildFallbackLayout([run], store, catalog, language, prefix).split('\n');
    return { id: `${prefix}a`, statements: lines.slice(1) };
}
