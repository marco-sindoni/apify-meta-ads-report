import { describe, expect, it } from 'vitest';
import { compose } from '../../src/compose/index.js';
import { layoutHints } from '../../src/compose/correction.js';
import { LAYOUT_ERROR_CODES } from '../../src/compose/types.js';
import { milano } from '../modules/helpers.js';
import { FakeLlm, selection } from './fake-llm.js';
import { GOOD_LAYOUT } from './layouts.js';

const MARKER = 'GENERATEDTEXTMARKER';
const farmacie = selection([{ module: 'leads', params: { categories: ['Farmacia'], gaps: ['noWebsite'] } }], 'it');
const mi = milano();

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
q = Query("get_report_data", {key: "leads.all"}, [])`;
        const llm = new FakeLlm([farmacie, rejected, GOOD_LAYOUT]);
        const composition = await compose({
            question: 'farmacie senza sito web',
            places: mi.places,
            quality: mi.quality,
            llm,
            logger: { info: () => undefined },
        });
        expect(composition.origin.layout).toBe('llm-corrected');
        const correction = llm.requests.at(-1)!.messages.at(-1)!.content;
        expect(correction).toContain('How to fix them:');
        expect(correction).toContain('No @functions');
        expect(correction).not.toContain(MARKER);
    });
});

describe('layout request size with the new rules (spec 012, T022)', () => {
    it.each(['milano', 'newYork'] as const)(
        '%s: default report with every module, full selection, under the cap',
        async (name) => {
            const { estimateTokens } = await import('../../src/modules/tokens.js');
            const { COMPOSE_CONFIG } = await import('../../src/compose/config.js');
            const helpers = await import('../modules/helpers.js');
            const data = name === 'milano' ? helpers.milano() : helpers.newYork();
            const llm = new FakeLlm([GOOD_LAYOUT]);
            await compose({ places: data.places, quality: data.quality, llm, logger: { info: () => undefined } });
            const request = llm.requests.find((r) => r.step === 'layout')!;
            // Measured 2026-12-19: system message 13,709 characters before spec 012, 12,217 after.
            expect(request.messages[0]!.content.length).toBeLessThan(13_000);
            expect(estimateTokens(request.messages)).toBeLessThanOrEqual(COMPOSE_CONFIG.LAYOUT_INPUT_CAP);
        },
    );
});

describe('repairs in the composition (spec 012, US1, FR-009, FR-010)', () => {
    const KEY_AS_NAME = `root = Stack([head, table])
head = CardHeader("Farmacie senza sito web")
table = Table([Col("Nome", leads.all.name), Col("Punteggio", leads.all.score)])`;
    const UNREPAIRABLE = `root = Stack([Table([Col("Nome", @Each(q, "item", item.name))])])
q = Query("get_report_data", {key: "leads.all"}, [])`;

    async function composeWith(script: string[]) {
        const lines: { message: string; data?: Record<string, unknown> }[] = [];
        const llm = new FakeLlm([farmacie, ...script]);
        const composition = await compose({
            question: 'farmacie senza sito web',
            places: mi.places,
            quality: mi.quality,
            llm,
            logger: { info: (message: string, data?: Record<string, unknown>) => lines.push({ message, data }) },
        });
        return { composition, llm, lines };
    }

    it('a repairable first answer is kept without a correction call', async () => {
        const { composition, llm, lines } = await composeWith([KEY_AS_NAME]);
        expect(composition.origin.layout).toBe('llm-repaired');
        expect(llm.steps().filter((s) => s === 'layout')).toHaveLength(1);
        expect(composition.layoutRepairs).toEqual({ kinds: ['data-key-reference'], droppedStatements: 0 });
        expect(composition.layout?.program).toContain('= Query("get_report_data", {key: "leads.all"}, [])');
        expect(composition.notes).toEqual([]);
        expect(lines.find((l) => l.message === 'Layout repaired')?.data).toEqual({
            attempt: 1,
            repairs: ['data-key-reference'],
            kept: true,
        });
        expect(composition.usage.calls.filter((c) => c.step === 'layout').map((c) => c.outcome)).toEqual(['accepted']);
    });

    it('a repairable correction gives llm-corrected-repaired, never a third call', async () => {
        const { composition, llm } = await composeWith([UNREPAIRABLE, KEY_AS_NAME]);
        expect(composition.origin.layout).toBe('llm-corrected-repaired');
        expect(llm.steps().filter((s) => s === 'layout')).toHaveLength(2);
        expect(composition.layoutRepairs?.kinds).toContain('data-key-reference');
    });

    it('nothing repairable: correction, then the standard layout as before', async () => {
        const { composition, llm } = await composeWith([UNREPAIRABLE, UNREPAIRABLE]);
        expect(composition.origin.layout).toBe('fallback');
        expect(composition.layoutRepairs).toBeUndefined();
        expect(llm.steps().filter((s) => s === 'layout')).toHaveLength(2);
        expect(composition.notes.map((n) => n.code)).toEqual(['layout-fallback']);
    });
});

describe('partial fallback in the composition (spec 012, US4)', () => {
    const ONE_BROKEN = `root = Stack([head, table, extra])
head = CardHeader("Farmacie senza sito web")
q = Query("get_report_data", {key: "leads.all"}, [])
table = Table([Col("Nome", q.name), Col("Punteggio", q.score)])
extra = TextContent(@Count(q))`;

    it('after the correction, one broken statement is dropped: llm-partial, no note', async () => {
        const lines: { message: string; data?: Record<string, unknown> }[] = [];
        const llm = new FakeLlm([farmacie, ONE_BROKEN, ONE_BROKEN]);
        const composition = await compose({
            question: 'farmacie senza sito web',
            places: mi.places,
            quality: mi.quality,
            llm,
            logger: { info: (message: string, data?: Record<string, unknown>) => lines.push({ message, data }) },
        });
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
