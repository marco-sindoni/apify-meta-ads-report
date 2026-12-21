import { describe, expect, it } from 'vitest';
import { describeKeys } from '../../src/compose/layout/prompt.js';
import { repairLayout, type RepairContext } from '../../src/compose/layout/repair.js';
import { validateLayout } from '../../src/compose/layout/validate.js';
import type { ExecutedRun } from '../../src/compose/types.js';
import { createCatalog } from '../../src/modules/index.js';
import { createResultStore } from '../../src/modules/store.js';
import { milano } from '../modules/helpers.js';

const catalog = createCatalog();
const mi = milano();
const store = createResultStore();
catalog.run({ module: 'density', params: { categories: ['Farmacia'], topK: 7 } }, mi.places, mi.quality, store);
const runs: ExecutedRun[] = [{ runId: 'density', module: 'density', params: store.params('density'), source: 'llm' }];
const placeholders = describeKeys(runs, store, catalog).placeholders.map((p) => p.key);
const ctx = (language = 'it'): RepairContext => ({ store, catalog, language, placeholders });

const ZONES = 'z = Query("get_report_data", {key: "density.ranking"}, [])';
const TABLE = 't = Table([Col("Zona", z.label), Col("Punteggio", z.score)])';
const valid = (program: string) => validateLayout(program, store, catalog).ok;
const repair = (program: string, language = 'it') => {
    const result = repairLayout(program, ctx(language));
    return { ...result, kinds: result.repairs.map((r) => r.kind), ok: valid(result.program) };
};

describe('repairLayout (spec 012, US1, contracts/layout-repair.md)', () => {
    it('digits-to-placeholder: a number equal to one offered placeholder only', () => {
        const program = `root = Stack([h, t])\nh = CardHeader("Le 7 zone più scoperte")\n${ZONES}\n${TABLE}`;
        expect(valid(program)).toBe(false);
        const r = repair(program);
        expect(r.kinds).toEqual(['digits-to-placeholder']);
        expect(r.program).toContain('CardHeader("Le {{density.params.topK}} zone più scoperte")');
        expect(r.ok).toBe(true);
    });

    it('text-dropped: a TextContent with a number that matches nothing is removed from its array', () => {
        const program = `root = Stack([h, t])\nh = Card([CardHeader("Zone"), TextContent("Ci sono 987654 farmacie"), TextContent("Fine")])\n${ZONES}\n${TABLE}`;
        const r = repair(program);
        expect(r.kinds).toEqual(['text-dropped']);
        expect(r.program).toContain('h = Card([CardHeader("Zone"), TextContent("Fine")])');
        expect(r.ok).toBe(true);
    });

    it('text-dropped: a statement-level TextContent is removed with its references', () => {
        const program = `root = Stack([h, note, t])\nh = CardHeader("Zone")\nnote = TextContent("Aperte dopo le 22")\n${ZONES}\n${TABLE}`;
        const r = repair(program);
        expect(r.kinds).toEqual(['text-dropped']);
        expect(r.program).toContain('root = Stack([h, t])');
        expect(r.program).not.toContain('note =');
        expect(r.ok).toBe(true);
    });

    it('text-dropped: an optional subtitle with digits is emptied', () => {
        const program = `root = Stack([h, t])\nh = CardHeader("Zone", "Dati del 2026")\n${ZONES}\n${TABLE}`;
        const r = repair(program);
        expect(r.kinds).toEqual(['text-dropped']);
        expect(r.program).toContain('CardHeader("Zone", "")');
        expect(r.ok).toBe(true);
    });

    it('standard-title: a title with digits that match nothing becomes the standard title of the module', () => {
        const program = `root = Stack([c])\nc = Card([CardHeader("Top 987654"), t])\n${ZONES}\n${TABLE}`;
        const r = repair(program);
        expect(r.kinds).toEqual(['standard-title']);
        expect(r.program).not.toContain('987654');
        expect(r.ok).toBe(true);
    });

    it('standard-title: a column label from the standard labels', () => {
        const program = `root = Stack([t])\n${ZONES}\nt = Table([Col("Zona 987654", z.label)])`;
        const r = repair(program);
        expect(r.kinds).toEqual(['standard-title']);
        expect(r.ok).toBe(true);
    });

    it('no standard text in a language without standard texts: never English in a German report', () => {
        const program = `root = Stack([t])\n${ZONES}\nt = Table([Col("Zone 987654", z.label)])`;
        const r = repair(program, 'de');
        expect(r.kinds).toEqual([]);
        expect(r.ok).toBe(false);
    });

    it('never keeps a scraped name with digits in a text', () => {
        const program = `root = Stack([h, t])\nh = Card([TextContent("Prova da Farmacia 2000 Srl")])\n${ZONES}\n${TABLE}`;
        const r = repair(program);
        expect(r.program).not.toContain('2000');
        expect(r.ok).toBe(true);
    });

    it('data-key-reference and inline-query become Query statements', () => {
        const program = `root = Stack([t, u])\nt = Table([Col("Zona", density.ranking.label)])\nu = Table([Col("Zona", Query("get_report_data", {key: "density.ranking"}, []).score)])`;
        const r = repair(program);
        expect(new Set(r.kinds)).toEqual(new Set(['data-key-reference', 'inline-query']));
        expect(r.program.match(/= Query\(/g)).toHaveLength(1);
        expect(r.ok).toBe(true);
    });

    it('never rewrites unknown keys or fields', () => {
        const program = `root = Stack([t])\nt = Table([Col("Zona", density.nothing.label), Col("X", density.ranking.nofield)])`;
        const r = repair(program);
        expect(r.kinds).toEqual([]);
    });

    it('query-defaults and outside-text', () => {
        const program = `Here is the layout:\nroot = Stack([t])\nz = Query("get_report_data", {key: "density.ranking"}, [{label: "x"}])\n${TABLE}\nHope this helps.`;
        const r = repair(program);
        expect(new Set(r.kinds)).toEqual(new Set(['outside-text', 'query-defaults']));
        expect(r.program.startsWith('root =')).toBe(true);
        expect(r.program).not.toContain('Hope');
        expect(r.ok).toBe(true);
    });

    it('is deterministic and leaves valid programs untouched', () => {
        const program = `root = Stack([h, t])\nh = CardHeader("Le 7 zone")\n${ZONES}\n${TABLE}`;
        expect(repairLayout(program, ctx())).toEqual(repairLayout(program, ctx()));
        const good = `root = Stack([t])\n\n${ZONES}\n${TABLE}`;
        expect(repairLayout(good, ctx())).toMatchObject({ program: good, repairs: [], changed: false });
    });
});

describe('texts in another language than the report (spec 012)', () => {
    const it_ = (program: string) => validateLayout(program, store, catalog, { language: 'it' });

    it('the validator rejects them, with the statement and without quoting the text', () => {
        const check = it_(
            `root = Stack([h, t])\nh = CardHeader("Zone", "Relative to the places found")\n${ZONES}\n${TABLE}`,
        );
        expect(check.ok).toBe(false);
        if (check.ok) return;
        expect(check.errors).toHaveLength(1);
        expect(check.errors[0]).toMatchObject({ code: 'wrong-language', statementId: 'h' });
        expect(check.errors[0]!.message).not.toContain('Relative');
    });

    it('optional text emptied, title from the standard texts, column label from the standard labels', () => {
        const program = `root = Stack([h, t])\nh = CardHeader("Underserved zones", "Relative to the places found")\n${ZONES}\nt = Table([Col("Zona", z.label), Col("Score", z.score)])`;
        const r = repairLayout(program, ctx());
        expect(r.program).not.toMatch(/Underserved|Relative|"Score"/);
        expect(r.repairs.map((x) => x.kind).sort()).toEqual(['standard-title', 'standard-title', 'text-dropped']);
        expect(it_(r.program).ok).toBe(true);
    });

    it('a TextContent in another language is dropped, never translated', () => {
        const program = `root = Stack([h, n, t])\nh = CardHeader("Zone poco servite")\nn = TextContent("These are the zones with the fewest pharmacies")\n${ZONES}\n${TABLE}`;
        const r = repairLayout(program, ctx());
        expect(r.program).not.toContain('These are');
        expect(it_(r.program).ok).toBe(true);
    });

    it('Italian texts in an English report are caught too', () => {
        const check = validateLayout(
            `root = Stack([h, t])\nh = CardHeader("Zone poco servite")\n${ZONES}\n${TABLE}`,
            store,
            catalog,
            {
                language: 'en',
            },
        );
        expect(check.ok).toBe(false);
    });
});
