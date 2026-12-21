import type { Catalog } from '../../modules/catalog.js';
import type { ResultStore } from '../../modules/store.js';
import { COMPOSE_CONFIG } from '../config.js';
import { getParser } from '../openui/parser.js';
import type { ExecutedRun, LayoutError } from '../types.js';
import { fallbackSection } from './fallback.js';
import { applyEdits, dropStatement, viewProgram, type Edit } from './program-text.js';

export interface SalvageContext {
    store: ResultStore;
    catalog: Catalog;
    language: string;
    runs: readonly ExecutedRun[];
}

/** data-model.md SalvageResult. */
export interface SalvageResult {
    program: string;
    droppedStatements: number;
    addedRuns: string[];
}

/** Errors about the whole program: nothing to salvage. */
const WHOLE_PROGRAM: ReadonlySet<LayoutError['code']> = new Set(['truncated', 'missing-root', 'too-large']);

/** Components that show data of a run: a run keeps a view if one of them reads one of its Queries. */
const VIEWS: ReadonlySet<string> = new Set([
    'Col',
    'HorizontalBarChart',
    'BarChart',
    'PieChart',
    'Series',
    'PlaceMap',
    'ZoneMap',
    'WeekGrid',
]);

interface Node {
    k?: string;
    type?: string;
    typeName?: string;
    props?: Record<string, unknown>;
    [field: string]: unknown;
}

/** Runs with at least one view reachable from root. */
function runsWithViews(program: string, store: ResultStore): Set<string> {
    const result = getParser().parse(program);
    const keys = new Map<string, string>();
    for (const q of result.queryStatements) {
        const args = q.argsAST as Node | null;
        const entries = args?.k === 'Obj' ? (args.entries as [string, Node][]) : [];
        const key = entries.find(([k]) => k === 'key')?.[1];
        if (key?.k === 'Str' && typeof key.v === 'string') keys.set(q.statementId, key.v);
    }
    const runs = new Set<string>();
    const refs = (value: unknown, out: Set<string>): void => {
        if (Array.isArray(value)) return value.forEach((v) => refs(v, out));
        if (typeof value !== 'object' || value === null) return;
        const node = value as Node;
        if (node.type === 'element') return; // nested elements are visited on their own
        if (node.k === 'RuntimeRef' && node.refType === 'query') out.add(String(node.n));
        for (const v of Object.values(node)) refs(v, out);
    };
    const visit = (value: unknown): void => {
        if (Array.isArray(value)) return value.forEach(visit);
        if (typeof value !== 'object' || value === null) return;
        const node = value as Node;
        if (node.type === 'element') {
            if (VIEWS.has(String(node.typeName))) {
                const used = new Set<string>();
                refs(Object.values(node.props ?? {}), used);
                for (const id of used) {
                    const runId = keys.get(id)?.split('.')[0];
                    if (runId && store.hasRun(runId)) runs.add(runId);
                }
            }
            for (const v of Object.values(node.props ?? {})) visit(v);
            return;
        }
        for (const v of Object.values(node)) visit(v);
    };
    visit(result.root);
    return runs;
}

/** Edit that appends `ids` to the children of the root Stack. */
function appendToRoot(program: string, ids: readonly string[]): Edit | undefined {
    const view = viewProgram(program);
    const root = view.statements.find((st) => st.id === 'root');
    const stack = view.calls.find(
        (c) => c.parent === -1 && c.name === 'Stack' && root && c.start >= root.rhs && c.start < root.end,
    );
    if (!stack || stack.bounds.length < 2) return undefined;
    const arg = program.slice(stack.bounds[0]! + 1, stack.bounds[1]!);
    const close = arg.lastIndexOf(']');
    if (close < 0) return undefined;
    const at = stack.bounds[0]! + 1 + close;
    const empty = arg.slice(arg.indexOf('[') + 1, close).trim() === '';
    return { start: at, end: at, text: `${empty ? '' : ', '}${ids.join(', ')}` };
}

/**
 * Partial fallback after the correction (spec 012, research R7, contracts/layout-repair.md): drops the statements
 * that still have errors, at most MAX_DROPPED_STATEMENTS, and adds the standard section of every run left without a
 * view of its data. Undefined when the errors are about the whole program or too many statements. The caller keeps
 * the result only if the full validation passes.
 */
export function salvageLayout(
    program: string,
    errors: readonly LayoutError[],
    ctx: SalvageContext,
): SalvageResult | undefined {
    if (errors.length === 0) return undefined;
    if (errors.some((e) => !e.statementId || e.statementId === 'root' || WHOLE_PROGRAM.has(e.code))) return undefined;
    const ids = [...new Set(errors.map((e) => e.statementId!))];
    if (ids.length > COMPOSE_CONFIG.MAX_DROPPED_STATEMENTS) return undefined;

    const view = viewProgram(program);
    const edits: Edit[] = [];
    for (const id of ids) {
        const drop = dropStatement(program, view, id);
        if (!drop) return undefined;
        edits.push(...drop);
    }
    let out = applyEdits(program, edits).trimEnd();

    const shown = runsWithViews(out, ctx.store);
    const missing = ctx.runs.filter((r) => !shown.has(r.runId));
    // Nothing of the LLM's data views left: that is the standard layout, which comes with its note.
    if (missing.length === ctx.runs.length) return undefined;
    const added: string[] = [];
    const sectionIds: string[] = [];
    missing.forEach((run, i) => {
        const section = fallbackSection(run, ctx.store, ctx.catalog, ctx.language, `fb${String.fromCharCode(97 + i)}`);
        out += `\n${section.statements.join('\n')}`;
        sectionIds.push(section.id);
        added.push(run.runId);
    });
    if (sectionIds.length > 0) {
        const edit = appendToRoot(out, sectionIds);
        if (!edit) return undefined;
        out = applyEdits(out, [edit]);
    }
    return { program: out, droppedStatements: ids.length, addedRuns: added };
}
