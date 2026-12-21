import { describe, expect, it } from 'vitest';
import { COMPOSE_CONFIG } from '../../src/compose/config.js';
import { layoutHints } from '../../src/compose/correction.js';
import { LAYOUT_ERROR_CODES } from '../../src/compose/types.js';
import { estimateTokens } from '../../src/modules/tokens.js';
import { composeWith, english, gymshark, italian } from './helpers.js';
import { GOOD_LAYOUT } from './layouts.js';

const MARKER = 'GENERATEDTEXTMARKER';
const QUESTION = 'annunci longevi di Gymshark';

describe('hints of the layout correction (spec 012, US2, FR-005)', () => {
    it('gives one hint per frequent code and expression kind', () => {
        for (const code of ['digits-in-text', 'unresolved-reference', 'truncated', 'missing-root', 'parse-error'])
            expect(layoutHints([{ code }])).toHaveLength(1);
        const kinds = ['operator:+', 'ternary', 'function:Each', 'index', 'number', 'variable', 'member-of-non-query'];
        for (const kind of kinds) expect(layoutHints([{ code: 'forbidden-expression', kind }])).toHaveLength(1);
        expect(layoutHints([{ code: 'digits-in-text' }, { code: 'digits-in-text' }])).toHaveLength(1);
        for (const hint of LAYOUT_ERROR_CODES.flatMap((code) => layoutHints([{ code }])))
            expect(hint).not.toMatch(/\{\{(?!<run>)[a-z]/);
    });

    it('the correction request carries the hints and never quotes the answer in its own text', async () => {
        const rejected = `root = Stack([CardHeader("${MARKER}"), Table([Col("Nome", @Each(q, "item", item.name))])])
q = Query("get_report_data", {key: "longevity.ads"}, [])`;
        const { composition, llm } = await composeWith([gymshark, rejected, GOOD_LAYOUT], QUESTION);
        expect(composition.origin.layout).toBe('llm-corrected');
        const correction = llm.requests.at(-1)!.messages.at(-1)!.content;
        expect(correction).toContain('How to fix them:');
        expect(correction).toContain('No @functions');
        expect(correction).not.toContain(MARKER);
    });
});

describe('layout request size', () => {
    it.each([
        ['Italian', italian],
        ['English', english],
    ])('%s: default report with every module, full selection, under the cap', async (_name, data) => {
        const { llm } = await composeWith([GOOD_LAYOUT], undefined, data);
        const request = llm.requests.find((r) => r.step === 'layout')!;
        expect(request.messages[0]!.content.length).toBeLessThan(13_000);
        expect(estimateTokens(request.messages)).toBeLessThanOrEqual(COMPOSE_CONFIG.LAYOUT_INPUT_CAP);
    });
});

describe('repairs in the composition (spec 012, US1, FR-009, FR-010)', () => {
    const KEY_AS_NAME = `root = Stack([head, table])
head = CardHeader("Annunci longevi")
table = Table([Col("Nome", longevity.ads.advertiser), Col("Giorni", longevity.ads.daysRunning)])`;
    const UNREPAIRABLE = `root = Stack([Table([Col("Nome", @Each(q, "item", item.name))])])
q = Query("get_report_data", {key: "longevity.ads"}, [])`;

    it('a repairable first answer is kept without a correction call', async () => {
        const { composition, llm, lines } = await composeWith([gymshark, KEY_AS_NAME], QUESTION);
        expect(composition.origin.layout).toBe('llm-repaired');
        expect(llm.steps().filter((s) => s === 'layout')).toHaveLength(1);
        expect(composition.layoutRepairs).toEqual({ kinds: ['data-key-reference'], droppedStatements: 0 });
        expect(composition.layout?.program).toContain('= Query("get_report_data", {key: "longevity.ads"}, [])');
        expect(composition.notes).toEqual([]);
        expect(lines.find((l) => l.message === 'Layout repaired')?.data).toEqual({
            attempt: 1,
            repairs: ['data-key-reference'],
            kept: true,
        });
        expect(composition.usage.calls.filter((c) => c.step === 'layout').map((c) => c.outcome)).toEqual(['accepted']);
    });

    it('a repairable correction gives llm-corrected-repaired, never a third call', async () => {
        const { composition, llm } = await composeWith([gymshark, UNREPAIRABLE, KEY_AS_NAME], QUESTION);
        expect(composition.origin.layout).toBe('llm-corrected-repaired');
        expect(llm.steps().filter((s) => s === 'layout')).toHaveLength(2);
        expect(composition.layoutRepairs?.kinds).toContain('data-key-reference');
    });

    it('nothing repairable: correction, then the standard layout as before', async () => {
        const { composition, llm } = await composeWith([gymshark, UNREPAIRABLE, UNREPAIRABLE], QUESTION);
        expect(composition.origin.layout).toBe('fallback');
        expect(composition.layoutRepairs).toBeUndefined();
        expect(llm.steps().filter((s) => s === 'layout')).toHaveLength(2);
        expect(composition.notes.map((n) => n.code)).toEqual(['layout-fallback']);
    });
});

describe('partial fallback in the composition (spec 012, US4)', () => {
    const ONE_BROKEN = `root = Stack([head, table, extra])
head = CardHeader("Annunci longevi")
q = Query("get_report_data", {key: "longevity.ads"}, [])
table = Table([Col("Nome", q.advertiser), Col("Giorni", q.daysRunning)])
extra = TextContent(@Count(q))`;

    it('after the correction, one broken statement is dropped: llm-partial, no note', async () => {
        const { composition, llm, lines } = await composeWith([gymshark, ONE_BROKEN, ONE_BROKEN], QUESTION);
        expect(composition.origin.layout).toBe('llm-partial');
        expect(composition.notes).toEqual([]);
        expect(composition.layoutRepairs).toEqual({ kinds: [], droppedStatements: 1 });
        expect(composition.layout?.program).not.toContain('@Count');
        expect(lines.find((l) => l.message === 'Layout salvaged')?.data).toEqual({
            droppedStatements: 1,
            addedRuns: 0,
            kept: true,
        });
        expect(llm.steps().filter((s) => s === 'layout')).toHaveLength(2);
    });
});
