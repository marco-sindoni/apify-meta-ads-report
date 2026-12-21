import type { Catalog } from '../../modules/catalog.js';
import type { ResultStore } from '../../modules/store.js';
import { reportLocale } from '../../render/format.js';
import { DATA_TOOL } from '../config.js';
import type { RepairKind } from '../types.js';
import { standardColumnLabel, standardMetricLabel, standardModuleTitle } from './fallback.js';
import { availableFields } from './fields.js';
import { matchPlaceholder, numbersInText } from './numbers-in-text.js';
import { DIGIT, extractPlaceholders, stripPlaceholders } from './placeholders.js';
import {
    applyEdits,
    argText,
    dropStatement,
    quote,
    removeFromArray,
    viewProgram,
    type Call,
    type Edit,
    type ProgramView,
} from './program-text.js';
import { foreignLanguage } from './text-language.js';
import { normalizeProgram } from './validate.js';

/** What the repairs may use (contracts/layout-repair.md): only data and placeholders the LLM was offered. */
export interface RepairContext {
    store: ResultStore;
    catalog: Catalog;
    language: string;
    /** Placeholders offered to the LLM (describeKeys). */
    placeholders: readonly string[];
}

/** data-model.md RepairResult. */
export interface RepairResult {
    program: string;
    repairs: { kind: RepairKind; place?: string }[];
    changed: boolean;
}

/** Positional props of the components (library schema order), for the props that hold text. */
const PROPS: Record<string, readonly string[]> = {
    TextContent: ['text', 'size'],
    CardHeader: ['title', 'subtitle'],
    Callout: ['variant', 'title', 'description', 'visible'],
    HorizontalBarChart: ['labels', 'series', 'variant', 'xLabel', 'yLabel'],
    BarChart: ['labels', 'series', 'variant', 'xLabel', 'yLabel', 'height'],
    Series: ['category', 'values'],
    Col: ['label', 'data', 'type'],
    TabItem: ['value', 'trigger', 'content'],
};

/** Elements dropped whole when their text keeps digits (FR-006 b). */
const DROPPABLE_ELEMENTS = new Set(['TextContent', 'Callout']);
/** Optional text props emptied when they keep digits (FR-006 b). */
const OPTIONAL_TEXT = new Set([
    'CardHeader.subtitle',
    'HorizontalBarChart.xLabel',
    'HorizontalBarChart.yLabel',
    'BarChart.xLabel',
    'BarChart.yLabel',
]);

/** Props whose strings are shown as text (checked for the report language, spec 012). */
const TEXT_PLACES = new Set([
    'TextContent.text',
    'CardHeader.title',
    'CardHeader.subtitle',
    'Callout.title',
    'Callout.description',
    'Series.category',
    'Col.label',
    'TabItem.trigger',
    ...OPTIONAL_TEXT,
]);

const KEY_ARG = /^\{\s*key\s*:\s*"([^"\\]+)"\s*\}$/;

interface Session {
    program: string;
    repairs: RepairResult['repairs'];
}

/** Query statements of the program: id → data key. */
function queryStatements(program: string, view: ProgramView): Map<string, string> {
    const map = new Map<string, string>();
    for (const call of view.calls) {
        if (call.name !== 'Query' || call.parent !== -1) continue;
        const statement = view.statements[call.statement];
        if (!statement || program.slice(statement.rhs, call.start).trim() !== '') continue;
        const key = KEY_ARG.exec(argText(program, call, 1) ?? '')?.[1];
        if (key) map.set(statement.id, key);
    }
    return map;
}

function usableKey(key: string, ctx: RepairContext): boolean {
    return ctx.store.has(key) && availableFields(key, ctx.store, ctx.catalog) !== undefined;
}

const emptyDefault = (key: string, ctx: RepairContext) => {
    const kind = availableFields(key, ctx.store, ctx.catalog)?.kind;
    return kind === 'metrics' || kind === 'params' ? '{}' : '[]';
};

/** Name of a statement that reads `key`: the existing one, or a new one added at the end of the program. */
function queryName(
    key: string,
    ctx: RepairContext,
    view: ProgramView,
    existing: Map<string, string>,
    added: Map<string, string>,
) {
    for (const [id, k] of existing) if (k === key) return id;
    const already = added.get(key);
    if (already) return already;
    const taken = new Set([...view.statements.map((s) => s.id), ...added.values()]);
    const base =
        'q' +
        key
            .split(/[^A-Za-z0-9]+/)
            .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
            .join('');
    let name = base;
    for (let n = 0; taken.has(name); n++)
        name = `${base}${String.fromCharCode(65 + (n % 26)).repeat(1 + Math.floor(n / 26))}`;
    added.set(key, name);
    return name;
}

const newStatements = (added: Map<string, string>, ctx: RepairContext) =>
    [...added]
        .map(([key, name]) => `\n${name} = Query(${quote(DATA_TOOL)}, {key: ${quote(key)}}, ${emptyDefault(key, ctx)})`)
        .join('');

/** outside-text: drops text before the root line and after the last statement. */
function repairOutsideText(s: Session): void {
    const program = normalizeProgram(s.program);
    const lines = program.split('\n');
    const rootLine = lines.findIndex((l) => /^\s*root\s*=/.test(l));
    let out = rootLine > 0 ? lines.slice(rootLine).join('\n') : program;
    const view = viewProgram(out);
    const last = view.statements[view.statements.length - 1];
    if (last && out.slice(last.end).trim() !== '') {
        // Text after the last statement: keep only up to the end of the last line that parses as a statement.
        out = out.slice(0, last.end);
    }
    // Lines between statements that are not statements (e.g. a sentence) are dropped too.
    const kept = viewProgram(out);
    const rebuilt = kept.statements.map((st) => out.slice(st.start, st.end)).join('\n');
    // Only whitespace differs (blank lines between statements): nothing to repair.
    if (rebuilt.replace(/\s/g, '') === s.program.replace(/\s/g, '')) return;
    s.repairs.push({ kind: 'outside-text' });
    s.program = rebuilt;
}

/** query-defaults and inline Query: every Query reads a literal key with an empty default, from its own statement. */
function repairQueries(s: Session, ctx: RepairContext): void {
    const view = viewProgram(s.program);
    const existing = queryStatements(s.program, view);
    const added = new Map<string, string>();
    const edits: Edit[] = [];
    for (const call of view.calls) {
        if (call.name !== 'Query' || call.end < 0) continue;
        const key = KEY_ARG.exec(argText(s.program, call, 1) ?? '')?.[1];
        if (!key || !usableKey(key, ctx)) continue;
        if (call.parent !== -1) {
            // Query written inside an expression: read it from a statement instead.
            edits.push({ start: call.start, end: call.end, text: queryName(key, ctx, view, existing, added) });
            s.repairs.push({ kind: 'inline-query' });
            continue;
        }
        const defaults = argText(s.program, call, 2);
        const extra = call.bounds.length > 4; // a fourth argument (refresh interval)
        if ((defaults !== undefined && !['[]', '{}', 'null'].includes(defaults)) || extra) {
            const from = call.bounds[2]! + 1;
            edits.push({ start: from, end: call.bounds[call.bounds.length - 1]!, text: ` ${emptyDefault(key, ctx)}` });
            s.repairs.push({ kind: 'query-defaults' });
        }
    }
    if (edits.length > 0 || added.size > 0) s.program = applyEdits(s.program, edits) + newStatements(added, ctx);
}

/**
 * data-key-reference: `leads.all.name` (a data key written as a name), or `q.all.name` where q already reads
 * `leads.all`, becomes a field of a Query statement for that key. Only for offered keys and existing fields.
 */
function repairDataKeyReferences(s: Session, ctx: RepairContext): void {
    const view = viewProgram(s.program);
    const existing = queryStatements(s.program, view);
    const defined = new Set(view.statements.map((st) => st.id));
    const added = new Map<string, string>();
    const edits: Edit[] = [];
    const chain = /(?<![\w$.])([A-Za-z_$][\w$]*)((?:\.[A-Za-z_$][\w$]*)+)(?![\w$(])/g;
    for (const m of view.code.matchAll(chain)) {
        const start = m.index;
        const end = start + m[0].length;
        const after = view.code.slice(end).trimStart();
        if (after.startsWith('=') && !after.startsWith('==')) continue; // left side of a statement
        const parts = [m[1]!, ...m[2]!.slice(1).split('.')];
        const base = parts[0]!;
        const baseKey = existing.get(base);
        if (baseKey) {
            const fields = availableFields(baseKey, ctx.store, ctx.catalog)?.fields ?? [];
            if (fields.includes(parts[1]!)) continue; // a valid field: nothing to repair
        } else if (defined.has(base)) continue; // a statement that is not a Query: not ours to rewrite
        // Candidate keys: the written path itself, and the key of the Query it starts from followed by the path.
        const paths = [parts, ...(baseKey ? [[...baseKey.split('.'), ...parts.slice(1)]] : [])];
        let replacement: string | undefined;
        for (const path of paths) {
            for (let cut = path.length; cut >= 2 && !replacement; cut--) {
                const key = path.slice(0, cut).join('.');
                if (!usableKey(key, ctx)) continue;
                const rest = path.slice(cut);
                const fields = availableFields(key, ctx.store, ctx.catalog)?.fields ?? [];
                if (rest.length === 0 || (rest.length === 1 && fields.includes(rest[0]!))) {
                    const name = queryName(key, ctx, view, existing, added);
                    replacement = rest.length === 0 ? name : `${name}.${rest[0]}`;
                }
            }
            if (replacement) break;
        }
        if (!replacement) continue;
        edits.push({ start, end, text: replacement });
        s.repairs.push({ kind: 'data-key-reference' });
    }
    if (edits.length > 0) s.program = applyEdits(s.program, edits) + newStatements(added, ctx);
}

/** Run ids whose data or placeholders a statement uses. */
function statementRuns(program: string, view: ProgramView, index: number, ctx: RepairContext): Set<string> {
    const statement = view.statements[index];
    const runs = new Set<string>();
    if (!statement) return runs;
    const queries = queryStatements(program, view);
    const code = view.code.slice(statement.rhs, statement.end);
    for (const id of code.match(/[A-Za-z_$][\w$]*/g) ?? []) {
        const key = queries.get(id);
        if (key) runs.add(key.split('.')[0]!);
    }
    for (const str of view.strings) {
        if (str.start < statement.rhs || str.end > statement.end) continue;
        for (const key of extractPlaceholders(str.value)) runs.add(key.split('.')[0]!);
    }
    return new Set([...runs].filter((r) => ctx.store.hasRun(r)));
}

/** Edits that drop a whole element: from its array, or its statement and every reference to it. */
function dropElement(program: string, view: ProgramView, call: Call): Edit[] | undefined {
    if (call.inArray) return [removeFromArray(program, call.start, call.end)];
    if (call.parent !== -1) return undefined;
    const statement = view.statements[call.statement];
    return statement ? dropStatement(program, view, statement.id) : undefined;
}

/** The card and metric key when `label` is the text of a card that holds only it and one figure. */
function statOf(view: ProgramView, label: Call): { card: Call; key: string } | undefined {
    const card = view.calls[label.parent];
    if (card?.name !== 'Card') return undefined;
    const children = view.calls.filter((c) => c.parent === label.parent);
    const other = children.find((c) => c !== label);
    if (children.length !== 2 || other?.name !== 'TextContent') return undefined;
    const texts = view.strings.filter((x) => view.calls[x.call] === other && x.arg === 0);
    const key = /^\{\{([^{}]+\.metrics\.[^{}.]+)\}\}$/.exec(texts[0]?.value ?? '')?.[1];
    return key ? { card, key } : undefined;
}

/**
 * digits-to-placeholder, text-dropped, standard-title (FR-006), and the same drops and standard texts for texts
 * written in another language than the report (wrong-language; never translated by us, never kept).
 */
function repairDigits(s: Session, ctx: RepairContext): void {
    const view = viewProgram(s.program);
    const queries = queryStatements(s.program, view);
    const locale = reportLocale(ctx.language).numberLocale;
    const edits: Edit[] = [];
    const insideQuery = (index: number) => {
        for (let c = index; c >= 0; c = view.calls[c]!.parent) if (view.calls[c]!.name === 'Query') return true;
        return false;
    };
    for (const str of view.strings) {
        if (str.call >= 0 && insideQuery(str.call)) continue;
        const call = str.call >= 0 ? view.calls[str.call] : undefined;
        const prop = call && !str.inArray ? PROPS[call.name]?.[str.arg] : undefined;
        const place = call && prop ? `${call.name}.${prop}` : call?.name;
        const digits = DIGIT.test(stripPlaceholders(str.value));
        const foreign =
            !digits && TEXT_PLACES.has(place ?? '') && foreignLanguage(str.value, ctx.language) !== undefined;
        if (!digits && !foreign) continue;

        // (a) every number maps to exactly one offered placeholder.
        if (digits) {
            let value = str.value;
            for (const n of numbersInText(str.value).reverse()) {
                const key = matchPlaceholder(n.raw, ctx.placeholders, ctx.store, ctx.catalog, locale);
                if (key) value = `${value.slice(0, n.start)}{{${key}}}${value.slice(n.end)}`;
            }
            if (!DIGIT.test(stripPlaceholders(value)) && !foreignLanguage(value, ctx.language)) {
                edits.push({ start: str.start, end: str.end, text: quote(value) });
                s.repairs.push({ kind: 'digits-to-placeholder', ...(place ? { place } : {}) });
                continue;
            }
        }
        if (!call || !prop) continue;

        // (b) optional text emptied, droppable elements dropped.
        if (OPTIONAL_TEXT.has(place!)) {
            edits.push({ start: str.start, end: str.end, text: '""' });
            s.repairs.push({ kind: 'text-dropped', place: place! });
            continue;
        }
        const stat = place === 'TextContent.text' ? statOf(view, call) : undefined;
        if (stat) {
            // The label of a figure: without it the figure would stand alone. Standard label, or no figure at all.
            const [runId, metric] = [stat.key.split('.')[0]!, stat.key.split('.')[2]!];
            const module = ctx.store.hasRun(runId) ? ctx.store.composerPackage(runId).module : undefined;
            const label = module && standardMetricLabel(module, metric, ctx.language, ctx.catalog);
            if (label && !DIGIT.test(label) && !foreignLanguage(label, ctx.language)) {
                edits.push({ start: str.start, end: str.end, text: quote(label) });
                s.repairs.push({ kind: 'standard-title', place: place! });
                continue;
            }
            const drop = dropElement(s.program, view, stat.card);
            if (drop) {
                edits.push(...drop);
                s.repairs.push({ kind: 'text-dropped', place: place! });
                continue;
            }
        }
        if (DROPPABLE_ELEMENTS.has(call.name)) {
            const drop = dropElement(s.program, view, call);
            if (drop) {
                edits.push(...drop);
                s.repairs.push({ kind: 'text-dropped', place: place! });
            }
            continue;
        }

        // (c) titles and labels from the standard texts in the report language.
        let standard: string | undefined;
        if (place === 'CardHeader.title' || place === 'TabItem.trigger') {
            const runs = statementRuns(s.program, view, call.statement, ctx);
            const only =
                runs.size === 1 ? [...runs][0] : ctx.store.runIds().length === 1 ? ctx.store.runIds()[0] : undefined;
            if (only) standard = standardModuleTitle(ctx.store.composerPackage(only).module, ctx.language, ctx.catalog);
        } else if (place === 'Col.label') {
            const data = /^([A-Za-z_$][\w$]*)\.([A-Za-z_$][\w$]*)$/.exec(argText(s.program, call, 1) ?? '');
            const key = data ? queries.get(data[1]!) : undefined;
            if (data && key) {
                standard = standardColumnLabel(data[2]!, ctx.language);
            }
        }
        if (standard && !DIGIT.test(standard) && !foreignLanguage(standard, ctx.language)) {
            edits.push({ start: str.start, end: str.end, text: quote(standard) });
            s.repairs.push({ kind: 'standard-title', place: place! });
        } else if (place === 'CardHeader.title') {
            const drop = dropElement(s.program, view, call);
            if (drop) {
                edits.push(...drop);
                s.repairs.push({ kind: 'text-dropped', place });
            }
        }
    }
    if (edits.length > 0) s.program = applyEdits(s.program, edits);
}

/**
 * Repairs the simple, safe cases of a rejected layout (spec 012, contracts/layout-repair.md). Deterministic; never
 * invents numbers or text, never copies text from the data, never calls the LLM. The caller keeps the result only if
 * the full validation passes (FR-008).
 */
export function repairLayout(program: string, ctx: RepairContext): RepairResult {
    const s: Session = { program, repairs: [] };
    repairOutsideText(s);
    repairQueries(s, ctx);
    repairDataKeyReferences(s, ctx);
    repairDigits(s, ctx);
    return { program: s.program, repairs: s.repairs, changed: s.program !== program };
}
