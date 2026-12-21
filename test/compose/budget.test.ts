import { describe, expect, it } from 'vitest';
import { CallBudget } from '../../src/compose/budget.js';
import { COMPOSE_CONFIG } from '../../src/compose/config.js';
import { compose } from '../../src/compose/index.js';
import { estimateCost, PRIMARY_MODEL } from '../../src/compose/llm/pricing.js';
import type { Place, QualityReport } from '../../src/data/types.js';
import { estimateTokens } from '../../src/modules/tokens.js';
import { FakeLlm, selection, type Scripted } from './fake-llm.js';
import { BAD_LAYOUT, GOOD_LAYOUT } from './layouts.js';
import { fullProfile, makePlace, milano, qualityFor } from '../modules/helpers.js';

const mi = milano();
const silent = { info: () => undefined };
const farmacie = selection([{ module: 'leads', params: { categories: ['Farmacia'] } }], 'it');

async function run(
    script: Scripted[],
    question: string | undefined = 'farmacie senza sito',
    places: readonly Place[] = mi.places,
    quality: QualityReport = mi.quality,
) {
    const llm = new FakeLlm(script);
    const composition = await compose({
        ...(question ? { question } : {}),
        places,
        quality,
        llm,
        logger: silent,
    });
    return { composition, llm };
}

const qualityOf = (places: Place[]) => qualityFor({ ...fullProfile(), placeCount: places.length });

/** Places with `count` distinct categories of `length` characters each. */
function manyCategories(count: number, length: number): Place[] {
    return Array.from({ length: count }, (_, i) => {
        const name = `${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26))} `.padEnd(
            length,
            'x',
        );
        return makePlace({ category: name, categories: [name], website: null });
    });
}

/** Ten leads whose names are `length` characters long. */
function longNames(length: number): Place[] {
    return Array.from({ length: 10 }, (_, i) => makePlace({ name: `${i} `.padEnd(length, 'n'), website: null }));
}

const sentCategories = (llm: FakeLlm, step: 'select' | 'params' = 'select') => {
    const content = llm.requests.find((r) => r.step === step)!.messages[1]!.content;
    return JSON.parse(content.slice(content.indexOf('{'))).categories.categories.length as number;
};
const sentSelection = (llm: FakeLlm) => {
    const content = llm.requests[0]!.messages[1]!.content;
    return JSON.parse(content.slice(content.indexOf('{'))).runs[0].package.selection.length as number;
};

describe('call budget and caps (US5, SC-004)', () => {
    it('an always-invalid LLM makes one correction per step, then default selection and fallback layout', async () => {
        const wrong = selection([{ module: 'leads', params: { categories: ['Palestra'] } }], 'it');
        const { composition, llm } = await run([wrong, wrong, BAD_LAYOUT, BAD_LAYOUT]);
        expect(llm.steps()).toEqual(['select', 'params', 'params', 'layout', 'layout']);
        expect(llm.remaining).toBe(0);
        expect(composition.origin).toEqual({ selection: 'fallback', layout: 'fallback' });
        expect(composition.notes.map((n) => n.code)).toEqual([
            'selection-fallback',
            'category-not-found',
            'layout-fallback',
        ]);
        // Step 1 was valid (accepted); its settings were not.
        expect(composition.usage.calls.map((c) => c.outcome)).toEqual([
            'accepted',
            'rejected',
            'rejected',
            'rejected',
            'rejected',
        ]);
    });

    it('refuses a call over MAX_LLM_CALLS', async () => {
        const budget = new CallBudget(new FakeLlm(Array.from({ length: 10 }, (_, i) => `answer ${i}`)), silent);
        const spec = {
            step: 'layout' as const,
            attempt: 1 as const,
            candidates: [[{ role: 'user' as const, content: 'x' }]],
            inputCap: 100,
            maxOutputTokens: 10,
        };
        for (let i = 0; i < COMPOSE_CONFIG.MAX_LLM_CALLS; i++) expect((await budget.call(spec)).kind).toBe('ok');
        expect(await budget.call(spec)).toEqual({ kind: 'exhausted' });
        expect(budget.callsSent).toBe(10);
        expect(budget.remaining()).toBe(0);
    });

    it('keeps the start order of calls running in parallel and records the module (spec 011, research R8)', async () => {
        let release: () => void = () => undefined;
        const gate = new Promise<void>((resolve) => (release = resolve));
        const llm = new FakeLlm(['slow', 'fast']);
        const slowFirst = {
            complete: async (request: Parameters<FakeLlm['complete']>[0]) => {
                const answer = llm.complete(request);
                if (request.module === 'leads') await gate;
                return answer;
            },
        };
        const budget = new CallBudget(slowFirst, silent);
        const spec = (module: string) => ({
            step: 'params' as const,
            module,
            attempt: 1 as const,
            candidates: [[{ role: 'user' as const, content: 'x' }]],
            inputCap: 100,
            maxOutputTokens: 10,
        });
        const first = budget.call(spec('leads'));
        const second = budget.call(spec('density'));
        await second;
        release();
        await first;
        expect(budget.usage().calls.map((c) => [c.step, c.module])).toEqual([
            ['params', 'leads'],
            ['params', 'density'],
        ]);
        expect(budget.remaining()).toBe(COMPOSE_CONFIG.MAX_LLM_CALLS - 2);
    });

    it.each(['network', 'credit', 'timeout', 'http', 'empty'] as const)(
        'a %s error skips the correction of that step and never throws',
        async (error) => {
            const { composition, llm } = await run([{ error }, { error }]);
            expect(llm.steps()).toEqual(['select', 'layout']);
            expect(composition.origin).toEqual({ selection: 'fallback', layout: 'fallback' });
            expect(composition.notes.map((n) => n.code)).toEqual(['llm-unavailable']);
            expect(composition.usage.calls).toEqual([
                expect.objectContaining({ step: 'select', outcome: 'error', errorKind: error, inputTokens: 0 }),
                expect.objectContaining({ step: 'layout', outcome: 'error', errorKind: error, inputTokens: 0 }),
            ]);
        },
    );

    it('an error on the correction keeps the fallback note of the step', async () => {
        const { composition, llm } = await run([farmacie, BAD_LAYOUT, { error: 'timeout' }]);
        expect(llm.steps()).toEqual(['select', 'params', 'layout', 'layout']);
        expect(composition.origin.layout).toBe('fallback');
        expect(composition.notes.map((n) => n.code)).toEqual(['layout-fallback']);
    });

    describe('select input over its cap (research R10)', () => {
        it('sends the full list of forty categories when it fits', async () => {
            const places = manyCategories(45, 20);
            const { llm } = await run(
                [selection([{ module: 'leads' }]), GOOD_LAYOUT],
                'leads',
                places,
                qualityOf(places),
            );
            expect(sentCategories(llm)).toBe(40);
        });

        it.each([
            [200, 40, 20],
            [400, 20, 10],
        ])('categories of %i characters: %i sent to step 1, %i to step 2', async (length, first, second) => {
            const places = manyCategories(45, length);
            const { llm } = await run(
                [selection([{ module: 'leads' }]), GOOD_LAYOUT],
                'leads',
                places,
                qualityOf(places),
            );
            expect(sentCategories(llm)).toBe(first);
            expect(sentCategories(llm, 'params')).toBe(second);
            expect(estimateTokens(llm.requests[0]!.messages)).toBeLessThanOrEqual(COMPOSE_CONFIG.SELECT_INPUT_CAP);
            expect(estimateTokens(llm.requests[1]!.messages)).toBeLessThanOrEqual(COMPOSE_CONFIG.PARAMS_INPUT_CAP);
        });

        it('skips the settings request when even ten categories are too large for it (spec 011)', async () => {
            const places = manyCategories(45, 800);
            const { composition, llm } = await run(
                [selection([{ module: 'leads' }]), GOOD_LAYOUT],
                'leads',
                places,
                qualityOf(places),
            );
            expect(llm.steps()).toEqual(['select', 'layout']);
            expect(composition.origin.selection).toBe('fallback');
            expect(composition.notes.map((n) => n.code)).toEqual(['input-too-large']);
            expect(composition.usage.calls[1]).toMatchObject({ step: 'params', outcome: 'skipped-too-large' });
        });

        it('skips the call when even ten categories are too large', async () => {
            const places = manyCategories(45, 1600);
            const { composition, llm } = await run([GOOD_LAYOUT], 'leads', places, qualityOf(places));
            expect(llm.steps()).not.toContain('select');
            expect(composition.origin.selection).toBe('fallback');
            expect(composition.notes.map((n) => n.code)).toContain('input-too-large');
            expect(composition.usage.calls[0]).toMatchObject({ step: 'select', outcome: 'skipped-too-large' });
        });
    });

    describe('layout input over its cap (research R10)', () => {
        it.each([
            [100, 10],
            [3000, 5],
            [5000, 3],
        ])('names of %i characters: top-K sent is %i', async (length, expected) => {
            const places = longNames(length);
            const { llm } = await run([GOOD_LAYOUT], '', places, qualityOf(places));
            expect(sentSelection(llm)).toBe(expected);
            expect(estimateTokens(llm.requests[0]!.messages)).toBeLessThanOrEqual(COMPOSE_CONFIG.LAYOUT_INPUT_CAP);
        });

        it('skips the call and uses the fallback when even top-K three is too large', async () => {
            const places = longNames(20000);
            const { composition, llm } = await run([], '', places, qualityOf(places));
            expect(llm.requests).toHaveLength(0);
            expect(composition.origin).toEqual({ selection: 'default', layout: 'fallback' });
            expect(composition.notes.map((n) => n.code)).toEqual(['input-too-large']);
        });
    });

    it('every sent request is under the cap of its step', async () => {
        const { llm } = await run([farmacie, BAD_LAYOUT, GOOD_LAYOUT]);
        for (const r of llm.requests) {
            const caps = {
                select: [COMPOSE_CONFIG.SELECT_INPUT_CAP, COMPOSE_CONFIG.SELECT_MAX_OUTPUT],
                params: [COMPOSE_CONFIG.PARAMS_INPUT_CAP, COMPOSE_CONFIG.PARAMS_MAX_OUTPUT],
                layout: [COMPOSE_CONFIG.LAYOUT_INPUT_CAP, COMPOSE_CONFIG.LAYOUT_MAX_OUTPUT],
            } as const;
            const [input, output] = caps[r.step];
            expect(estimateTokens(r.messages)).toBeLessThanOrEqual(input);
            expect(r.maxOutputTokens).toBe(output);
            expect(r.timeoutMs).toBe(COMPOSE_CONFIG.CALL_TIMEOUT_MS);
        }
    });

    it('records every call with tokens, cost and totals (US5.1, data-model.md LlmCall)', async () => {
        const { composition } = await run([
            {
                content: JSON.stringify({
                    runs: [{ module: 'leads', part: 'farmacie' }],
                    language: 'it',
                    uncovered: [],
                }),
                inputTokens: 2000,
                outputTokens: 60,
                cost: 0.0003,
                model: 'a/one',
            },
            {
                content: '{"categories":["Farmacia"]}',
                inputTokens: 1500,
                outputTokens: 20,
                cost: 0.0002,
                model: 'a/one',
            },
            { content: GOOD_LAYOUT, inputTokens: 6000, outputTokens: 400, model: PRIMARY_MODEL },
        ]);
        const { calls, ...totals } = composition.usage;
        expect(calls).toEqual([
            {
                step: 'select',
                attempt: 1,
                model: 'a/one',
                inputTokens: 2000,
                outputTokens: 60,
                cost: 0.0003,
                costEstimated: false,
                durationMs: expect.any(Number),
                outcome: 'accepted',
            },
            {
                step: 'params',
                module: 'leads',
                attempt: 1,
                model: 'a/one',
                inputTokens: 1500,
                outputTokens: 20,
                cost: 0.0002,
                costEstimated: false,
                durationMs: expect.any(Number),
                outcome: 'accepted',
            },
            {
                step: 'layout',
                attempt: 1,
                model: PRIMARY_MODEL,
                inputTokens: 6000,
                outputTokens: 400,
                cost: estimateCost(PRIMARY_MODEL, 6000, 400),
                costEstimated: true,
                durationMs: expect.any(Number),
                outcome: 'accepted',
            },
        ]);
        expect(totals).toEqual({
            totalInputTokens: 9500,
            totalOutputTokens: 480,
            totalCost: 0.0003 + 0.0002 + estimateCost(PRIMARY_MODEL, 6000, 400),
            costEstimated: true,
        });
    });

    it('prices an unknown model as the most expensive known one', () => {
        expect(estimateCost('x/unknown', 1_000_000, 1_000_000)).toBe(0.14 + 0.5);
        expect(estimateCost(PRIMARY_MODEL, 1_000_000, 0)).toBe(0.1);
    });

    it('logs each call and the total without the question or scraped text', async () => {
        const lines: [string, Record<string, unknown> | undefined][] = [];
        const llm = new FakeLlm([farmacie, GOOD_LAYOUT]);
        await compose({
            question: 'farmacie senza sito web',
            places: mi.places,
            quality: mi.quality,
            llm,
            logger: { info: (m, d) => lines.push([m, d]) },
        });
        expect(lines.map(([m]) => m)).toEqual(['LLM call', 'LLM call', 'LLM call', 'Composition done']);
        const text = JSON.stringify(lines);
        expect(text).not.toContain('farmacie senza sito');
        expect(text).not.toContain(mi.places[0]!.name);
        expect(lines[1]![1]).toMatchObject({ step: 'params', module: 'leads' });
        expect(lines[3]![1]).toMatchObject({ calls: 3, origin: { selection: 'llm', layout: 'llm' } });
    });
});
