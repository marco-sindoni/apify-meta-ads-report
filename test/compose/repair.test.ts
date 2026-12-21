import { describe, expect, it } from 'vitest';
import { describeKeys } from '../../src/compose/layout/prompt.js';
import { repairLayout, type RepairContext } from '../../src/compose/layout/repair.js';
import { validateLayout } from '../../src/compose/layout/validate.js';
import type { ExecutedRun } from '../../src/compose/types.js';
import { createCatalog } from '../../src/modules/index.js';
import { createResultStore } from '../../src/modules/store.js';
import { italian } from './helpers.js';

const catalog = createCatalog();
const store = createResultStore();
catalog.run({ module: 'longevity', params: { minDays: 7 } }, italian.ads, italian.quality, store);
const runs: ExecutedRun[] = [
    { runId: 'longevity', module: 'longevity', params: store.params('longevity'), source: 'llm' },
];
const placeholders = describeKeys(runs, store, catalog).placeholders.map((p) => p.key);
const ctx = (language = 'it'): RepairContext => ({ store, catalog, language, placeholders });

const PAGES = 'z = Query("get_report_data", {key: "longevity.byAdvertiser"}, [])';
const TABLE = 't = Table([Col("Pagina", z.advertiser), Col("Giorni", z.longestDays)])';
const valid = (program: string) => validateLayout(program, store, catalog).ok;
const repair = (program: string, language = 'it') => {
    const result = repairLayout(program, ctx(language));
    return { ...result, kinds: result.repairs.map((r) => r.kind), ok: valid(result.program) };
};

describe('repairLayout (spec 012, US1, contracts/layout-repair.md)', () => {
    it('digits-to-placeholder: a number equal to one offered placeholder only', () => {
        const program = `root = Stack([h, t])\nh = CardHeader("Le 7 pagine più costanti")\n${PAGES}\n${TABLE}`;
        expect(valid(program)).toBe(false);
        const r = repair(program);
        expect(r.kinds).toEqual(['digits-to-placeholder']);
        expect(r.program).toContain('CardHeader("Le {{longevity.params.minDays}} pagine più costanti")');
        expect(r.ok).toBe(true);
    });

    it('text-dropped: a TextContent with a number that matches nothing is removed from its array', () => {
        const program = `root = Stack([h, t])\nh = Card([CardHeader("Pagine"), TextContent("Ci sono 987654 annunci"), TextContent("Fine")])\n${PAGES}\n${TABLE}`;
        const r = repair(program);
        expect(r.kinds).toEqual(['text-dropped']);
        expect(r.program).toContain('h = Card([CardHeader("Pagine"), TextContent("Fine")])');
        expect(r.ok).toBe(true);
    });

    it('text-dropped: a statement-level TextContent is removed with its references', () => {
        const program = `root = Stack([h, note, t])\nh = CardHeader("Pagine")\nnote = TextContent("Attivi dopo le 22")\n${PAGES}\n${TABLE}`;
        const r = repair(program);
        expect(r.kinds).toEqual(['text-dropped']);
        expect(r.program).toContain('root = Stack([h, t])');
        expect(r.program).not.toContain('note =');
        expect(r.ok).toBe(true);
    });

    it('standard-title: the label of a figure is never dropped alone', () => {
        const program = (metric: string) =>
            `root = Stack([k, t])\nk = Stack([Card([TextContent("Da oltre 987654 giorni", "small"), TextContent("{{longevity.metrics.${metric}}}", "large-heavy")]), Card([TextContent("Annunci", "small"), TextContent("{{longevity.metrics.activeAds}}", "large-heavy")])], "row")\n${PAGES}\n${TABLE}`;
        const known = repair(program('over90Share'));
        expect(known.program).toContain('TextContent("In corso da oltre un trimestre", "small")');
        expect(known.kinds).toEqual(['standard-title']);
        expect(known.ok).toBe(true);
        // No standard label in Italian: the figure goes with its label.
        const unknown = repair(program('medianActiveDays'));
        expect(unknown.program).not.toContain('medianActiveDays');
        expect(unknown.kinds).toEqual(['text-dropped']);
        expect(unknown.ok).toBe(true);
    });

    it('text-dropped: an optional subtitle with digits is emptied', () => {
        const program = `root = Stack([h, t])\nh = CardHeader("Pagine", "Dati del 2026")\n${PAGES}\n${TABLE}`;
        const r = repair(program);
        expect(r.kinds).toEqual(['text-dropped']);
        expect(r.program).toContain('CardHeader("Pagine", "")');
        expect(r.ok).toBe(true);
    });

    it('standard-title: a title with digits that match nothing becomes the standard title of the module', () => {
        const program = `root = Stack([c])\nc = Card([CardHeader("Top 987654"), t])\n${PAGES}\n${TABLE}`;
        const r = repair(program);
        expect(r.kinds).toEqual(['standard-title']);
        expect(r.program).not.toContain('987654');
        expect(r.ok).toBe(true);
    });

    it('standard-title: a column label from the standard labels', () => {
        const program = `root = Stack([t])\n${PAGES}\nt = Table([Col("Pagina 987654", z.advertiser)])`;
        const r = repair(program);
        expect(r.kinds).toEqual(['standard-title']);
        expect(r.ok).toBe(true);
    });

    it('no standard text in a language without standard texts: never English in a German report', () => {
        const program = `root = Stack([t])\n${PAGES}\nt = Table([Col("Seite 987654", z.advertiser)])`;
        const r = repair(program, 'de');
        expect(r.kinds).toEqual([]);
        expect(r.ok).toBe(false);
    });

    it('never keeps a scraped name with digits in a text', () => {
        const program = `root = Stack([h, t])\nh = Card([TextContent("Prova da Materassi 2000 Srl")])\n${PAGES}\n${TABLE}`;
        const r = repair(program);
        expect(r.program).not.toContain('2000');
        expect(r.ok).toBe(true);
    });

    it('data-key-reference and inline-query become Query statements', () => {
        const program = `root = Stack([t, u])\nt = Table([Col("Pagina", longevity.byAdvertiser.advertiser)])\nu = Table([Col("Pagina", Query("get_report_data", {key: "longevity.byAdvertiser"}, []).longestDays)])`;
        const r = repair(program);
        expect(new Set(r.kinds)).toEqual(new Set(['data-key-reference', 'inline-query']));
        expect(r.program.match(/= Query\(/g)).toHaveLength(1);
        expect(r.ok).toBe(true);
    });

    it('never rewrites unknown keys or fields', () => {
        const program = `root = Stack([t])\nt = Table([Col("Pagina", longevity.nothing.advertiser), Col("X", longevity.byAdvertiser.nofield)])`;
        const r = repair(program);
        expect(r.kinds).toEqual([]);
    });

    it('query-defaults and outside-text', () => {
        const program = `Here is the layout:\nroot = Stack([t])\nz = Query("get_report_data", {key: "longevity.byAdvertiser"}, [{advertiser: "x"}])\n${TABLE}\nHope this helps.`;
        const r = repair(program);
        expect(new Set(r.kinds)).toEqual(new Set(['outside-text', 'query-defaults']));
        expect(r.program.startsWith('root =')).toBe(true);
        expect(r.program).not.toContain('Hope');
        expect(r.ok).toBe(true);
    });

    it('is deterministic and leaves valid programs untouched', () => {
        const program = `root = Stack([h, t])\nh = CardHeader("Le 7 pagine")\n${PAGES}\n${TABLE}`;
        expect(repairLayout(program, ctx())).toEqual(repairLayout(program, ctx()));
        const good = `root = Stack([t])\n\n${PAGES}\n${TABLE}`;
        expect(repairLayout(good, ctx())).toMatchObject({ program: good, repairs: [], changed: false });
    });
});

describe('texts in another language than the report (spec 012)', () => {
    const it_ = (program: string) => validateLayout(program, store, catalog, { language: 'it' });

    it('the validator rejects them, with the statement and without quoting the text', () => {
        const check = it_(
            `root = Stack([h, t])\nh = CardHeader("Pagine", "Only the ads still running")\n${PAGES}\n${TABLE}`,
        );
        expect(check.ok).toBe(false);
        if (check.ok) return;
        expect(check.errors).toHaveLength(1);
        expect(check.errors[0]).toMatchObject({ code: 'wrong-language', statementId: 'h' });
        expect(check.errors[0]!.message).not.toContain('Only the ads');
    });

    it('optional text emptied, title from the standard texts, column label from the standard labels', () => {
        const program = `root = Stack([h, t])\nh = CardHeader("Longest running ads", "Only the ads still running")\n${PAGES}\nt = Table([Col("Pagina", z.advertiser), Col("Longest run", z.longestDays)])`;
        const r = repairLayout(program, ctx());
        expect(r.program).not.toMatch(/Longest|Only the/);
        expect(r.repairs.map((x) => x.kind).sort()).toEqual(['standard-title', 'standard-title', 'text-dropped']);
        expect(it_(r.program).ok).toBe(true);
    });

    it('a TextContent in another language is dropped, never translated', () => {
        const program = `root = Stack([h, n, t])\nh = CardHeader("Annunci che durano di più")\nn = TextContent("These are the pages with the longest ads")\n${PAGES}\n${TABLE}`;
        const r = repairLayout(program, ctx());
        expect(r.program).not.toContain('These are');
        expect(it_(r.program).ok).toBe(true);
    });

    it('Italian texts in an English report are caught too', () => {
        const check = validateLayout(
            `root = Stack([h, t])\nh = CardHeader("Annunci che durano di più")\n${PAGES}\n${TABLE}`,
            store,
            catalog,
            {
                language: 'en',
            },
        );
        expect(check.ok).toBe(false);
    });
});
