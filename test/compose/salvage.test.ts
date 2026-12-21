import { describe, expect, it } from 'vitest';
import { salvageLayout, type SalvageContext } from '../../src/compose/layout/salvage.js';
import { validateLayout } from '../../src/compose/layout/validate.js';
import type { ExecutedRun } from '../../src/compose/types.js';
import { createCatalog } from '../../src/modules/index.js';
import { createResultStore } from '../../src/modules/store.js';
import { italian } from './helpers.js';

const catalog = createCatalog();
const store = createResultStore();
catalog.run({ module: 'longevity' }, italian.ads, italian.quality, store);
catalog.run({ module: 'messaging' }, italian.ads, italian.quality, store);
const runs: ExecutedRun[] = ['longevity', 'messaging'].map((id) => ({
    runId: id,
    module: id as ExecutedRun['module'],
    params: store.params(id),
    source: 'llm',
}));
const ctx: SalvageContext = { store, catalog, language: 'it', runs };

const errorsOf = (program: string) => {
    const r = validateLayout(program, store, catalog);
    if (r.ok) throw new Error('expected errors');
    return r.errors;
};
const salvage = (program: string) => salvageLayout(program, errorsOf(program), ctx);

const LONGEVITY = 'q = Query("get_report_data", {key: "longevity.ads"}, [])\nlt = Table([Col("Pagina", q.advertiser)])';
const OFFERS = 'z = Query("get_report_data", {key: "messaging.offers"}, [])\nzt = Table([Col("Offerta", z.offer)])';
const broken = (id: string) => `${id} = TextContent(@Count(q))`;

describe('salvageLayout (spec 012, US4, research R7)', () => {
    it('drops one broken statement and keeps the rest', () => {
        const program = `root = Stack([lt, x, zt])\n${LONGEVITY}\n${OFFERS}\n${broken('x')}`;
        const r = salvage(program)!;
        expect(r).toMatchObject({ droppedStatements: 1, addedRuns: [] });
        expect(r.program).toContain('root = Stack([lt, zt])');
        expect(validateLayout(r.program, store, catalog).ok).toBe(true);
    });

    it('drops two, refuses three', () => {
        const two = `root = Stack([lt, x, y, zt])\n${LONGEVITY}\n${OFFERS}\n${broken('x')}\n${broken('y')}`;
        expect(salvage(two)?.droppedStatements).toBe(2);
        const three = `root = Stack([lt, x, y, w, zt])\n${LONGEVITY}\n${OFFERS}\n${broken('x')}\n${broken('y')}\n${broken('w')}`;
        expect(salvage(three)).toBeUndefined();
    });

    it('refuses errors in root and errors about the whole program', () => {
        expect(salvage(`root = Stack([lt, TextContent(@Count(q))])\n${LONGEVITY}`)).toBeUndefined();
        const errors = [{ code: 'truncated' as const, message: 'm', statementId: 'x' }];
        expect(salvageLayout(`root = Stack([lt])\n${LONGEVITY}`, errors, ctx)).toBeUndefined();
    });

    it('adds the standard section of a run left without views, with its own identifiers', () => {
        const program = `root = Stack([lt, zt])\n${LONGEVITY}\nz = Query("get_report_data", {key: "messaging.offers"}, [])\nzt = Table([Col("Offerta", @Each(z, "r", r.offer))])`;
        const r = salvage(program)!;
        expect(r).toMatchObject({ droppedStatements: 1, addedRuns: ['messaging'] });
        expect(r.program).toMatch(/root = Stack\(\[lt, fbaa\]\)/);
        expect(validateLayout(r.program, store, catalog).ok).toBe(true);
    });

    it('refuses when no view of the LLM is left: that is the standard layout', () => {
        const program = `root = Stack([x])\n${broken('x')}\nq = Query("get_report_data", {key: "longevity.ads"}, [])`;
        expect(salvage(program)).toBeUndefined();
    });
});
