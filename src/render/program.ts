/**
 * Prepares a validated layout program for the page (research R2, R3, R6): removes statements that the root
 * does not reach, replaces placeholders with formatted numbers, annotates table columns with their format,
 * and collects the data keys and maps it uses.
 */
import { columnFormat, placeholderFormat } from '../compose/layout/fields.js';
import { PLACEHOLDER_PATTERN } from '../compose/layout/placeholders.js';
import { getParser, type OpenUiParseResult } from '../compose/openui/parser.js';
import type { Catalog } from '../modules/catalog.js';
import type { ResultStore } from '../modules/store.js';
import { formatNumber, MISSING_VALUE } from './format.js';
import type { PreparedProgram, ReportLocale } from './types.js';

const STATEMENT_START = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/;
const MAX_PRUNE_PASSES = 20;

interface Statement {
    id: string | undefined;
    text: string;
}

function splitStatements(program: string): Statement[] {
    const statements: Statement[] = [];
    for (const line of program.split('\n')) {
        const id = STATEMENT_START.exec(line)?.[1];
        if (id !== undefined || statements.length === 0) statements.push({ id, text: line });
        else statements[statements.length - 1]!.text += `\n${line}`;
    }
    return statements;
}

/** Names of runtime references (Query results) used anywhere under `node`. */
function referencedNames(node: unknown, out = new Set<string>()): Set<string> {
    if (Array.isArray(node)) {
        for (const n of node) referencedNames(n, out);
    } else if (typeof node === 'object' && node !== null) {
        const o = node as Record<string, unknown>;
        if (o.k === 'RuntimeRef' && typeof o.n === 'string') out.add(o.n);
        for (const v of Object.values(o)) referencedNames(v, out);
    }
    return out;
}

/** Removes statements not reachable from root, until none is left (FR-006). */
export function pruneProgram(program: string): { program: string; pruned: string[]; parsed: OpenUiParseResult } {
    const pruned: string[] = [];
    let current = program;
    for (let pass = 0; pass < MAX_PRUNE_PASSES; pass++) {
        const parsed = getParser().parse(current);
        const orphaned = new Set(parsed.meta.orphaned);
        // Unused Query statements are not reported as orphaned by the parser.
        const used = referencedNames(parsed.root);
        for (const q of parsed.queryStatements) if (!used.has(q.statementId)) orphaned.add(q.statementId);
        if (orphaned.size === 0) return { program: current, pruned, parsed };
        const kept = splitStatements(current).filter((s) => !(s.id !== undefined && orphaned.has(s.id)));
        pruned.push(...[...orphaned].sort());
        current = kept.map((s) => s.text).join('\n');
    }
    throw new Error('Pruning the layout program did not converge');
}

/** Query statement id → data key. */
export function queryKeys(parsed: OpenUiParseResult): Map<string, string> {
    const keys = new Map<string, string>();
    for (const q of parsed.queryStatements) {
        const args = q.argsAST as { k?: string; entries?: [string, { k?: string; v?: unknown }][] } | null;
        const entry = args?.k === 'Obj' ? args.entries?.find(([name]) => name === 'key') : undefined;
        if (entry && entry[1].k === 'Str' && typeof entry[1].v === 'string') keys.set(q.statementId, entry[1].v);
    }
    return keys;
}

interface ElementLike {
    type?: string;
    typeName?: string;
    props?: Record<string, unknown>;
    statementId?: string;
}

/** Every PlaceMap and ZoneMap whose rows are a Query result (contracts/render.md, spec 007). */
function collectMaps(parsed: OpenUiParseResult, keys: Map<string, string>): PreparedProgram['maps'] {
    const maps: PreparedProgram['maps'] = [];
    const visit = (value: unknown, statementId: string | undefined): void => {
        if (Array.isArray(value)) return value.forEach((v) => visit(v, statementId));
        if (typeof value !== 'object' || value === null) return;
        const element = value as ElementLike;
        if (element.type === 'element') {
            const sid = element.statementId ?? statementId;
            if (element.typeName === 'PlaceMap' || element.typeName === 'ZoneMap') {
                const rows = element.props?.rows as { k?: string; n?: string; refType?: string } | undefined;
                const key = rows?.k === 'RuntimeRef' && rows.n ? keys.get(rows.n) : undefined;
                if (key) maps.push({ statementId: sid ?? 'root', dataKey: key });
            }
            for (const v of Object.values(element.props ?? {})) visit(v, sid);
        }
    };
    visit(parsed.root, undefined);
    return maps;
}

/** Replaces `{{key}}` with the formatted value; missing or non-numeric values become a dash (FR-011, FR-014). */
export function replacePlaceholders(
    program: string,
    resolve: (key: string) => string | undefined,
): { program: string; missing: string[] } {
    const missing = new Set<string>();
    const replaced = program.replace(PLACEHOLDER_PATTERN, (_m, key: string) => {
        const value = resolve(key);
        if (value === undefined) {
            missing.add(key);
            return MISSING_VALUE;
        }
        return value;
    });
    return { program: replaced, missing: [...missing].sort() };
}

const COL_CALL =
    /Col\(\s*("(?:[^"\\\n]|\\.)*")\s*,\s*([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z_][A-Za-z0-9_]*)\s*(?:,\s*"(string|number|action)"\s*)?\)/y;

/**
 * Adds the declared format to `Col(label, q.field[, type])` calls outside string literals (research R3).
 * Other Col forms are left as they are (shown as text).
 */
export function annotateColumns(
    program: string,
    formatOf: (queryId: string, field: string) => string | undefined,
): string {
    let out = '';
    let i = 0;
    while (i < program.length) {
        const ch = program[i]!;
        if (ch === '"') {
            // copy a string literal as is
            let j = i + 1;
            while (j < program.length && program[j] !== '"') j += program[j] === '\\' ? 2 : 1;
            out += program.slice(i, j + 1);
            i = j + 1;
            continue;
        }
        const prev = i > 0 ? program[i - 1]! : ' ';
        if (ch === 'C' && !/[A-Za-z0-9_]/.test(prev)) {
            COL_CALL.lastIndex = i;
            const m = COL_CALL.exec(program);
            if (m) {
                const [, label, queryId, field, type] = m;
                const format = formatOf(queryId!, field!);
                out += format ? `Col(${label}, ${queryId}.${field}, "${type ?? 'number'}", "${format}")` : m[0];
                i += m[0].length;
                continue;
            }
        }
        out += ch;
        i += 1;
    }
    return out;
}

const STR = /"(?:[^"\\\n]|\\.)*"/.source;
const VALUE_CALL = new RegExp(
    `(ZoneMap|WeekGrid)\\(\\s*([A-Za-z_][A-Za-z0-9_]*)\\s*,\\s*(${STR})\\s*(?:,\\s*(${STR})\\s*)?\\)`,
    'y',
);

/**
 * Adds the declared format of the value column to `ZoneMap(q, "column"[, caption])` (spec 007) and
 * `WeekGrid(q, "column"[, caption])` (spec 008) calls outside string literals, as the render-only fourth prop;
 * an absent caption becomes "".
 */
export function annotateZoneMaps(
    program: string,
    formatOf: (queryId: string, field: string) => string | undefined,
): string {
    let out = '';
    let i = 0;
    while (i < program.length) {
        const ch = program[i]!;
        if (ch === '"') {
            let j = i + 1;
            while (j < program.length && program[j] !== '"') j += program[j] === '\\' ? 2 : 1;
            out += program.slice(i, j + 1);
            i = j + 1;
            continue;
        }
        const prev = i > 0 ? program[i - 1]! : ' ';
        if ((ch === 'Z' || ch === 'W') && !/[A-Za-z0-9_]/.test(prev)) {
            VALUE_CALL.lastIndex = i;
            const m = VALUE_CALL.exec(program);
            if (m) {
                const [, component, queryId, value, caption] = m;
                const format = formatOf(queryId!, JSON.parse(value!) as string);
                out += format ? `${component}(${queryId}, ${value}, ${caption ?? '""'}, "${format}")` : m[0];
                i += m[0].length;
                continue;
            }
        }
        out += ch;
        i += 1;
    }
    return out;
}

/** data-model.md PreparedProgram. */
export function prepareProgram(
    program: string,
    store: ResultStore,
    catalog: Catalog,
    locale: ReportLocale,
): PreparedProgram {
    const { program: prunedProgram, pruned, parsed } = pruneProgram(program);
    const keys = queryKeys(parsed);

    const { program: withNumbers, missing } = replacePlaceholders(prunedProgram, (key) => {
        const value = store.get(key);
        if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
        return formatNumber(value, placeholderFormat(key, store, catalog), locale.numberLocale);
    });

    const formatOf = (queryId: string, field: string) => {
        const key = keys.get(queryId);
        return key ? columnFormat(key, field, store, catalog) : undefined;
    };
    const annotated = annotateZoneMaps(annotateColumns(withNumbers, formatOf), formatOf);

    return {
        program: annotated,
        dataKeys: [...new Set(keys.values())].sort(),
        missingPlaceholders: missing,
        prunedStatements: pruned,
        maps: collectMaps(parsed, keys),
    };
}
