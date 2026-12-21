import { describe, expect, it } from 'vitest';
import { CallBudget } from '../../src/compose/budget.js';
import { COMPOSE_CONFIG } from '../../src/compose/config.js';
import { estimateCost, PRIMARY_MODEL } from '../../src/compose/llm/pricing.js';
import type { AcceptedResult, Ad } from '../../src/data/types.js';
import { estimateTokens } from '../../src/modules/tokens.js';
import { makeAd, qualityFor } from '../modules/helpers.js';
import { FakeLlm, selection } from './fake-llm.js';
import { composeWith, gymshark } from './helpers.js';
import { BAD_LAYOUT, GOOD_LAYOUT, GOOD_LAYOUT_EN } from './layouts.js';

const silent = { info: () => undefined };
const dataOf = (ads: Ad[]): AcceptedResult => ({ status: 'accepted', ads, quality: qualityFor(ads) }) as AcceptedResult;
const longevity = selection([{ module: 'longevity' }]);

/** `count` ads of distinct pages whose names are `length` characters long. */
const manyAdvertisers = (count: number, length: number) =>
    dataOf(Array.from({ length: count }, (_, i) => makeAd({ advertiserName: `${i} `.padEnd(length, 'x') })));

const payload = (content: string) => JSON.parse(content.slice(content.indexOf('{')));
const sentAdvertisers = (llm: FakeLlm, step: 'select' | 'params') =>
    payload(llm.requests.find((r) => r.step === step)!.messages[1]!.content).advertisers.advertisers.length as number;

const callSpec = (module?: string) => ({
    step: 'params' as const,
    ...(module ? { module } : {}),
    attempt: 1 as const,
    candidates: [[{ role: 'user' as const, content: 'x' }]],
    inputCap: 100,
    maxOutputTokens: 10,
});

describe('call budget and caps', () => {
    it('an always-invalid LLM gets one correction per step, then the default selection and the standard layout', async () => {
        const wrong = selection([{ module: 'longevity', params: { advertisers: ['Nobody'] } }]);
        const { composition, llm } = await composeWith([wrong, wrong, BAD_LAYOUT, BAD_LAYOUT], 'inserzioni di Nobody');
        expect(llm.steps()).toEqual(['select', 'params', 'params', 'layout', 'layout']);
        expect(composition.origin).toEqual({ selection: 'fallback', layout: 'fallback' });
        expect(composition.notes.map((n) => n.code)).toEqual([
            'selection-fallback',
            'advertiser-not-found',
            'layout-fallback',
        ]);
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
        for (let i = 0; i < COMPOSE_CONFIG.MAX_LLM_CALLS; i++)
            expect((await budget.call({ ...callSpec(), step: 'layout' })).kind).toBe('ok');
        expect(await budget.call({ ...callSpec(), step: 'layout' })).toEqual({ kind: 'exhausted' });
        expect(budget.remaining()).toBe(0);
    });

    it('keeps the start order of calls running in parallel and records the module', async () => {
        let release: () => void = () => undefined;
        const gate = new Promise<void>((resolve) => (release = resolve));
        const llm = new FakeLlm(['slow', 'fast']);
        const budget = new CallBudget(
            {
                complete: async (request) => {
                    const answer = llm.complete(request);
                    if (request.module === 'longevity') await gate;
                    return answer;
                },
            },
            silent,
        );
        const first = budget.call(callSpec('longevity'));
        await budget.call(callSpec('messaging'));
        release();
        await first;
        expect(budget.usage().calls.map((c) => c.module)).toEqual(['longevity', 'messaging']);
    });

    it.each(['network', 'credit', 'timeout', 'http', 'empty'] as const)(
        'a %s error skips the correction of that step and never throws',
        async (error) => {
            const { composition, llm } = await composeWith([{ error }, { error }], 'chi fa più pubblicità?');
            expect(llm.steps()).toEqual(['select', 'layout']);
            expect(composition.origin).toEqual({ selection: 'fallback', layout: 'fallback' });
            expect(composition.notes.map((n) => n.code)).toEqual(['llm-unavailable']);
        },
    );

    it('an error on the correction keeps the fallback note of the step', async () => {
        const { composition } = await composeWith([gymshark, BAD_LAYOUT, { error: 'timeout' }], 'Gymshark');
        expect(composition.origin.layout).toBe('fallback');
        expect(composition.notes.map((n) => n.code)).toEqual(['layout-fallback']);
    });

    it('shortens the advertiser list until the request fits, then skips the call', async () => {
        const short = await composeWith([longevity, GOOD_LAYOUT_EN], 'longest', manyAdvertisers(45, 20));
        expect(sentAdvertisers(short.llm, 'select')).toBe(COMPOSE_CONFIG.ADVERTISER_LIST_LIMIT);

        const long = await composeWith([longevity, GOOD_LAYOUT_EN], 'longest', manyAdvertisers(45, 600));
        for (const step of ['select', 'params'] as const) {
            expect(sentAdvertisers(long.llm, step)).toBeLessThan(COMPOSE_CONFIG.ADVERTISER_LIST_LIMIT);
        }

        const huge = await composeWith([], 'longest', manyAdvertisers(45, 20_000));
        expect(huge.llm.requests).toHaveLength(0);
        expect(huge.composition.notes.map((n) => n.code)).toContain('input-too-large');
        expect(huge.composition.usage.calls[0]).toMatchObject({ step: 'select', outcome: 'skipped-too-large' });
        expect(huge.composition.layout).toBeDefined();
    });

    it('every sent request is under the cap of its step', async () => {
        const runs = [
            await composeWith([gymshark, BAD_LAYOUT, GOOD_LAYOUT], 'Gymshark'),
            await composeWith([longevity, GOOD_LAYOUT_EN], 'longest', manyAdvertisers(45, 600)),
        ];
        const caps = {
            select: [COMPOSE_CONFIG.SELECT_INPUT_CAP, COMPOSE_CONFIG.SELECT_MAX_OUTPUT],
            params: [COMPOSE_CONFIG.PARAMS_INPUT_CAP, COMPOSE_CONFIG.PARAMS_MAX_OUTPUT],
            layout: [COMPOSE_CONFIG.LAYOUT_INPUT_CAP, COMPOSE_CONFIG.LAYOUT_MAX_OUTPUT],
        } as const;
        for (const r of runs.flatMap((x) => x.llm.requests)) {
            expect(estimateTokens(r.messages)).toBeLessThanOrEqual(caps[r.step][0]);
            expect(r.maxOutputTokens).toBe(caps[r.step][1]);
            expect(r.timeoutMs).toBe(COMPOSE_CONFIG.CALL_TIMEOUT_MS);
        }
    });

    it('records every call with tokens, cost and totals', async () => {
        const { composition } = await composeWith(
            [
                {
                    content: JSON.stringify({ runs: [{ module: 'longevity', part: 'x' }], uncovered: [] }),
                    inputTokens: 2000,
                    outputTokens: 60,
                    cost: 0.0003,
                    model: 'a/one',
                },
                { content: '{}', inputTokens: 1500, outputTokens: 20, cost: 0.0002, model: 'a/one' },
                { content: GOOD_LAYOUT, inputTokens: 6000, outputTokens: 400, model: PRIMARY_MODEL },
            ],
            'annunci più longevi',
        );
        const { calls, ...totals } = composition.usage;
        expect(calls.map((c) => [c.step, c.module, c.cost, c.costEstimated])).toEqual([
            ['select', undefined, 0.0003, false],
            ['params', 'longevity', 0.0002, false],
            ['layout', undefined, estimateCost(PRIMARY_MODEL, 6000, 400), true],
        ]);
        expect(totals).toEqual({
            totalInputTokens: 9500,
            totalOutputTokens: 480,
            totalCost: 0.0003 + 0.0002 + estimateCost(PRIMARY_MODEL, 6000, 400),
            costEstimated: true,
        });
    });

    it('logs each call and the total without the question or scraped text', async () => {
        const { lines } = await composeWith([gymshark, GOOD_LAYOUT], 'annunci longevi di Gymshark');
        expect(lines.map((l) => l.message)).toEqual(['LLM call', 'LLM call', 'LLM call', 'Composition done']);
        expect(JSON.stringify(lines)).not.toMatch(/annunci longevi|Gymshark/);
        expect(lines[3]?.data).toMatchObject({ calls: 3, origin: { selection: 'llm', layout: 'llm' } });
    });
});
