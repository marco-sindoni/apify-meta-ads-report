import { describe, expect, it } from 'vitest';
import { CallBudget } from '../../src/compose/budget.js';
import { planRuns } from '../../src/compose/select/plan.js';
import { createCatalog } from '../../src/modules/index.js';
import { FakeLlm, selection, type Scripted } from './fake-llm.js';
import { english, italian } from './helpers.js';

const catalog = createCatalog();

async function plan(question: string, script: Scripted[], data = italian, maxCalls?: number) {
    const llm = new FakeLlm(script);
    const budget = maxCalls === undefined ? new CallBudget(llm) : new CallBudget(llm, undefined, undefined, maxCalls);
    const result = await planRuns({ question, ads: data.ads, quality: data.quality, catalog, budget });
    return { result, llm, budget };
}

describe('select step', () => {
    it('runs the chosen module with its settings', async () => {
        const { result, llm } = await plan('annunci di Gymshark attivi da oltre 30 giorni', [
            selection([{ module: 'longevity', params: { advertisers: ['gymshark'], minDays: 30 } }]),
        ]);
        expect(llm.steps()).toEqual(['select', 'params']);
        expect(result.origin).toBe('llm');
        expect(result.language).toBe('it');
        expect(result.runs).toEqual([
            {
                runId: 'longevity',
                module: 'longevity',
                params: expect.objectContaining({ advertisers: ['Gymshark'], minDays: 30 }),
                source: 'llm',
            },
        ]);
        const rows = result.store.get('longevity.ads') as { advertiser: string; daysRunning: number }[];
        expect(rows.length).toBeGreaterThan(0);
        expect(rows.every((r) => r.advertiser === 'Gymshark' && r.daysRunning >= 30)).toBe(true);
    });

    it.each([
        ['Who runs the most ads?', [{ module: 'advertisers' }], ['advertisers.table']],
        ['When do they launch new ads?', [{ module: 'calendar' }], ['calendar.periods']],
        ['Which offers do they use?', [{ module: 'messaging' }], ['messaging.offers']],
        ['Which age groups see them?', [{ module: 'audience' }], ['audience.ages']],
        [
            'Longest-running ads, and how many ads per format',
            [{ module: 'longevity' }, { module: 'explore', params: { groupBy: 'format' } }],
            ['longevity.ads', 'explore.groups'],
        ],
    ])('"%s" fills the tables of its modules', async (question, runs, keys) => {
        const { result } = await plan(question, [selection(runs)], english);
        expect(result.runs.map((r) => r.module)).toEqual(runs.map((r) => r.module));
        for (const key of keys) expect((result.store.get(key) as unknown[]).length, key).toBeGreaterThan(0);
    });

    it('runs two views of the same module with distinct keys named by the code', async () => {
        const { result } = await plan('confronta Gymshark ed Eminflex', [
            selection([
                { module: 'longevity', params: { advertisers: ['Gymshark'] } },
                { module: 'longevity', params: { advertisers: ['Eminflex'] } },
            ]),
        ]);
        expect(result.runs.map((r) => r.runId)).toEqual(['longevity', 'longevity2']);
        expect(result.store.has('longevity2.ads')).toBe(true);
    });

    it('corrects wrong settings once, sending back the answer and the errors', async () => {
        const { result, llm, budget } = await plan('Nobody e Gymshark', [
            selection([{ module: 'longevity', params: { advertisers: ['Nobody'] } }]),
            selection([{ module: 'longevity', params: { advertisers: ['Gymshark'] } }]),
        ]);
        expect(result.origin).toBe('llm-corrected');
        const correction = llm.requests[2]!.messages;
        expect(correction.at(-2)).toEqual({ role: 'assistant', content: '{"advertisers":["Nobody"]}' });
        expect(correction.at(-1)?.content).toContain('"Nobody" is not in the data');
        expect(budget.usage().calls.map((c) => c.outcome)).toEqual(['accepted', 'rejected', 'accepted']);
    });

    it('falls back to the default report after two wrong answers, naming the missing advertiser', async () => {
        const wrong = selection([{ module: 'longevity', params: { advertisers: ['Nobody'] } }]);
        const { result } = await plan('annunci di Nobody', [wrong, wrong]);
        expect(result.origin).toBe('fallback');
        expect(result.runs.every((r) => r.source === 'default')).toBe(true);
        expect(result.notes.map((n) => n.code)).toEqual(['selection-fallback', 'advertiser-not-found']);
        expect(result.notes[1]?.details).toEqual([{ generated: 'Nobody' }]);
    });
});

describe('numbers of the question', () => {
    const question = 'Ads running for at least 90 days with 50% off';
    const without = selection([{ module: 'explore', params: { offers: ['percentDiscount'] } }]);
    const used = selection([{ module: 'explore', params: { minDays: 90, textContains: '50%' } }]);

    it('asks once more when a number is left out, and takes the corrected choice', async () => {
        const { result, llm } = await plan(question, [without, used], english);
        expect(result.origin).toBe('llm-corrected');
        expect(result.runs[0]?.params).toMatchObject({ minDays: 90 });
        expect(llm.requests[2]?.messages.at(-1)?.content).toContain('"90"');
        expect(result.notes).toEqual([]);
    });

    it('keeps the first choice with a note when the correction still leaves it out', async () => {
        const { result } = await plan(question, [without, without], english);
        expect(result.origin).toBe('llm');
        expect(result.notes.find((n) => n.code === 'question-number-unused')?.message).toMatch(/: 90, 50$/);
    });

    it('does not ask again when every number is used', async () => {
        expect((await plan(question, [used], english)).llm.steps()).toEqual(['select', 'params']);
    });

    it('with two runs asks again only the run whose part names the missing number', async () => {
        const { result, llm } = await plan('annunci attivi da almeno 60 giorni, e quanti per formato', [
            JSON.stringify({
                runs: [
                    { module: 'longevity', part: 'annunci attivi da almeno 60 giorni' },
                    { module: 'explore', part: 'quanti per formato' },
                ],
                uncovered: [],
            }),
            '{}',
            '{"groupBy":"format"}',
            '{"minDays":60}',
        ]);
        expect(llm.requests.map((r) => r.module ?? '')).toEqual(['', 'longevity', 'explore', 'longevity']);
        expect(result.runs[0]?.params).toMatchObject({ minDays: 60 });
    });
});

describe('two-step choice: corrections and fallbacks', () => {
    const question = 'annunci di Gymshark, e quanti per formato';
    const choice = (...modules: string[]) =>
        JSON.stringify({ runs: modules.map((module) => ({ module, part: `parte ${module}` })), uncovered: [] });
    const BAD = '{"groupBy":"format","sortBy":"nope"}';

    it('corrects step 1 once before any settings request; default report when it stays wrong', async () => {
        const fixed = await plan('annunci longevi', [choice('spend'), choice('longevity'), '{}']);
        expect(fixed.llm.steps()).toEqual(['select', 'select', 'params']);
        expect(fixed.llm.requests[1]!.messages.at(-1)?.content).toContain('Unknown module "spend"');
        expect(fixed.result.origin).toBe('llm-corrected');

        const wrong = await plan('annunci longevi', [choice('spend'), choice('spend')]);
        expect(wrong.result.origin).toBe('fallback');
        expect(wrong.result.notes.map((n) => n.code)).toEqual(['selection-fallback']);
    });

    it('sends each settings request the part of its run and the other runs', async () => {
        const { llm } = await plan(question, [choice('longevity', 'explore'), '{}', '{"groupBy":"format"}']);
        const last = (i: number) => llm.requests[i]!.messages.at(-1)!.content;
        expect(last(1)).toContain('"part":"parte longevity","others":[{"module":"explore"');
        expect(last(2)).toContain('"part":"parte explore","others":[{"module":"longevity"');
        expect(llm.requests[1]!.jsonSchema).toMatchObject({ name: 'longevity_params' });
    });

    it('corrects only the run with wrong settings, with its own errors', async () => {
        const { result, llm } = await plan(question, [
            choice('longevity', 'explore'),
            '{}',
            BAD,
            '{"groupBy":"format"}',
        ]);
        expect(llm.requests.map((r) => r.module ?? '')).toEqual(['', 'longevity', 'explore', 'explore']);
        expect(result.origin).toBe('llm-corrected');
        expect(result.runs.map((r) => r.module)).toEqual(['longevity', 'explore']);
    });

    it('skips a run whose settings stay wrong or get no answer, with a note naming the analysis', async () => {
        const scripts: Scripted[][] = [
            ['{}', BAD, BAD],
            ['{}', { error: 'http' }],
        ];
        for (const script of scripts) {
            const { result } = await plan(question, [choice('longevity', 'explore'), ...script]);
            expect(result.runs.map((r) => r.module)).toEqual(['longevity']);
            expect(result.notes).toEqual([
                expect.objectContaining({
                    code: 'run-params-invalid',
                    module: 'explore',
                    message: expect.stringContaining('Explore: filter, group, sort'),
                }),
            ]);
        }
    });

    it('no answer to any settings request gives the default report with the llm-unavailable note', async () => {
        const { result } = await plan('annunci longevi', [choice('longevity'), { error: 'timeout' }]);
        expect(result.origin).toBe('fallback');
        expect(result.notes.map((n) => n.code)).toEqual(['llm-unavailable']);
    });

    it('keeps calls for the layout: runs left without a request use their defaults, with a note', async () => {
        const script = [choice('longevity', 'messaging', 'calendar', 'advertisers'), '{}', '{}'];
        const { result, budget } = await plan('x', script, italian, 5);
        expect(budget.remaining()).toBe(2);
        expect(result.runs).toHaveLength(4);
        expect(result.notes.map((n) => [n.code, n.module])).toEqual([
            ['run-params-default', 'calendar'],
            ['run-params-default', 'advertisers'],
        ]);
    });
});
