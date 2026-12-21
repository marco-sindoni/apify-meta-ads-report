import { describe, expect, it } from 'vitest';
import { CallBudget } from '../../src/compose/budget.js';
import { planRuns } from '../../src/compose/select/plan.js';
import { createCatalog } from '../../src/modules/index.js';
import { FakeLlm, selection, type Scripted } from './fake-llm.js';
import { milano, newYork } from '../modules/helpers.js';

const catalog = createCatalog();
const mi = milano();
const ny = newYork();

async function plan(question: string, script: Scripted[], data = mi) {
    const llm = new FakeLlm(script);
    const budget = new CallBudget(llm);
    const result = await planRuns({ question, places: data.places, quality: data.quality, catalog, budget });
    return { result, llm, budget };
}

describe('select step (US1)', () => {
    it('runs leads filtered on Farmacia without website (US1.1)', async () => {
        const { result, llm, budget } = await plan('farmacie senza sito web', [
            selection([{ module: 'leads', params: { categories: ['Farmacia'], gaps: ['noWebsite'] } }], 'it'),
        ]);
        expect(result.origin).toBe('llm');
        expect(result.language).toBe('it');
        expect(result.runs).toEqual([
            {
                runId: 'leads',
                module: 'leads',
                params: expect.objectContaining({ categories: ['Farmacia'], gaps: ['noWebsite'] }),
                source: 'llm',
            },
        ]);
        const rows = result.store.get('leads.all') as { category: string }[];
        expect(rows.length).toBeGreaterThan(0);
        expect(rows.every((r) => r.category === 'Farmacia')).toBe(true);
        expect(llm.steps()).toEqual(['select', 'params']);
        expect(budget.usage().calls[0]).toMatchObject({ step: 'select', attempt: 1, outcome: 'accepted' });
        expect(budget.usage().calls[1]).toMatchObject({ step: 'params', module: 'leads', outcome: 'accepted' });
    });

    it('sends only the question, the catalog and the untrusted categories', async () => {
        const { llm } = await plan('farmacie senza sito web', [selection([{ module: 'leads' }], 'it')]);
        const request = llm.requests[0]!;
        expect(request.jsonSchema).toBeDefined();
        const [system, context, question] = request.messages;
        expect(system?.role).toBe('system');
        const payload = JSON.parse(context!.content.slice(context!.content.indexOf('{')));
        expect(Object.keys(payload)).toEqual(['catalog', 'categories']);
        expect(payload.categories.categories[0]).toEqual({ name: { untrusted: 'Farmacia' }, places: 50 });
        expect(question?.content).toContain('<user_question>"farmacie senza sito web"</user_question>');
    });

    it('accepts a category of the English data for an Italian question (US1.2)', async () => {
        const { result } = await plan(
            'pizzerie con la scheda non rivendicata',
            [selection([{ module: 'leads', params: { categories: ['Pizza restaurant'], gaps: ['unclaimed'] } }], 'it')],
            ny,
        );
        expect(result.origin).toBe('llm');
        expect(result.runs[0]?.params).toMatchObject({ categories: ['Pizza restaurant'] });
    });

    it('runs two views of the same module with distinct keys named by the code (US1.3, spec 011)', async () => {
        const { result } = await plan('confronta i lead senza sito con quelli con voto basso', [
            selection(
                [
                    { module: 'leads', params: { gaps: ['noWebsite'] } },
                    { module: 'leads', as: 'leadsLowRating', params: { gaps: ['lowRating'] } },
                ],
                'it',
            ),
        ]);
        expect(result.runs.map((r) => r.runId)).toEqual(['leads', 'leads2']);
        expect(result.runs[1]?.params).toMatchObject({ gaps: ['lowRating'] });
        expect(result.store.has('leads.all')).toBe(true);
        expect(result.store.has('leads2.all')).toBe(true);
    });

    it('corrects a wrong answer once, sending back the answer and the errors', async () => {
        const wrong = selection([{ module: 'leads', params: { categories: ['Palestra'] } }], 'it');
        const { result, llm, budget } = await plan('palestre e farmacie senza sito', [
            wrong,
            selection([{ module: 'leads', params: { categories: ['Farmacia'] } }], 'it'),
        ]);
        expect(result.origin).toBe('llm-corrected');
        // The correction goes to the settings request of the run only (spec 011, FR-011).
        expect(llm.steps()).toEqual(['select', 'params', 'params']);
        const correction = llm.requests[2]!.messages;
        expect(correction.at(-2)).toEqual({ role: 'assistant', content: JSON.stringify({ categories: ['Palestra'] }) });
        expect(correction.at(-1)?.content).toContain('"Palestra" is not in the data');
        expect(budget.usage().calls.map((c) => c.outcome)).toEqual(['accepted', 'rejected', 'accepted']);
    });

    it('falls back to the default selection after two wrong answers, saying the category is missing (US1.4)', async () => {
        const wrong = selection([{ module: 'leads', params: { categories: ['Palestra'] } }], 'it');
        const { result, llm } = await plan('palestre senza sito', [wrong, wrong]);
        expect(llm.steps()).toEqual(['select', 'params', 'params']);
        expect(result.origin).toBe('fallback');
        expect(result.runs).toEqual([
            { runId: 'leads', module: 'leads', params: expect.any(Object), source: 'default' },
            { runId: 'density', module: 'density', params: expect.any(Object), source: 'default' },
            { runId: 'hours', module: 'hours', params: expect.any(Object), source: 'default' },
        ]);
        expect(result.notes.map((n) => n.code)).toEqual(['selection-fallback', 'category-not-found']);
        expect(result.notes[1]?.details).toEqual([{ generated: 'Palestra' }]);
    });
});

describe('zone questions choose density (spec 007, FR-022)', () => {
    it.each([
        ['dove conviene aprire una farmacia?', mi, ['Farmacia'], 'it'],
        ['In which areas are steak houses concentrated?', ny, ['Steak house'], 'en'],
        ['Which neighborhood has the fewest restaurants?', ny, [], 'en'],
    ] as const)('"%s" runs density with the expected categories', async (question, data, categories, language) => {
        const { result } = await plan(
            question,
            [selection([{ module: 'density', params: { categories: [...categories] } }], language)],
            data,
        );
        expect(result.origin).toBe('llm');
        expect(result.runs).toEqual([
            {
                runId: 'density',
                module: 'density',
                params: expect.objectContaining({ categories: [...categories] }),
                source: 'llm',
            },
        ]);
        expect(result.store.has('density.ranking')).toBe(true);
    });

    it('a misspelled density category gets the same correction as leads', async () => {
        const wrong = selection([{ module: 'density', params: { categories: ['Pharmacy'] } }], 'it');
        const right = selection([{ module: 'density', params: { categories: ['Farmacia'] } }], 'it');
        const { result, llm } = await plan('dove aprire una farmacia', [wrong, right]);
        expect(llm.requests.at(-1)!.messages.at(-1)?.content).toContain('Pharmacy');
        expect(result.runs[0]?.params).toEqual(expect.objectContaining({ categories: ['Farmacia'] }));
    });
});

describe('opening-hours questions choose hours (spec 008, FR-020)', () => {
    it.each([
        ['in che orari mancano farmacie aperte?', mi, { categories: ['Farmacia'] }, 'it'],
        ['When are restaurants closed late at night?', ny, { fromHour: 20 }, 'en'],
    ] as const)('"%s" runs hours with the expected settings', async (question, data, params, language) => {
        const { result } = await plan(
            question,
            [selection([{ module: 'hours', params: { ...params } }], language)],
            data,
        );
        expect(result.origin).toBe('llm');
        expect(result.runs).toEqual([
            { runId: 'hours', module: 'hours', params: expect.objectContaining(params), source: 'llm' },
        ]);
        expect(result.store.has('hours.bands') && result.store.has('hours.week')).toBe(true);
    });

    it('impossible hours get a correction with the allowed values', async () => {
        const wrong = selection([{ module: 'hours', params: { fromHour: 22, toHour: 6 } }], 'en');
        const right = selection([{ module: 'hours', params: { fromHour: 22 } }], 'en');
        const { result, llm } = await plan('Who is open after ten at night?', [wrong, right], ny);
        expect(llm.requests.at(-1)!.messages.at(-1)?.content).toContain('fromHour');
        expect(result.runs[0]?.params).toEqual(expect.objectContaining({ fromHour: 22, toHour: 24 }));
    });
});

describe('explore questions (spec 009, FR-022)', () => {
    it.each([
        [
            'quante farmacie ci sono per CAP?',
            mi,
            [{ module: 'explore', params: { categories: ['farmacia'], groupBy: 'postalCode' } }],
            'it',
            ['explore.groups'],
        ],
        [
            'Restaurants with at least 1,000 reviews and a rating below 4.5, most reviewed first',
            ny,
            [
                {
                    module: 'explore',
                    params: { groupBy: 'none', reviews: { atLeast: 1000 }, rating: { below: 4.5 }, sortBy: 'reviews' },
                },
            ],
            'en',
            ['explore.places'],
        ],
        [
            'farmacie senza sito web, e quante farmacie ci sono per CAP',
            mi,
            [
                { module: 'leads', params: { categories: ['Farmacia'], gaps: ['noWebsite'] } },
                { module: 'explore', params: { categories: ['Farmacia'], groupBy: 'postalCode' } },
            ],
            'it',
            ['leads.all', 'explore.groups'],
        ],
        [
            'Who should I call first to sell a website?',
            ny,
            [{ module: 'leads', params: { gaps: ['noWebsite'] } }],
            'en',
            ['leads.all'],
        ],
    ] as const)('"%s" runs the expected modules', async (question, data, runs, language, keys) => {
        const { result } = await plan(
            question,
            [
                selection(
                    runs.map((r) => ({ ...r, params: { ...r.params } })),
                    language,
                ),
            ],
            data,
        );
        expect(result.origin).toBe('llm');
        expect(result.runs.map((r) => r.module)).toEqual(runs.map((r) => r.module));
        for (const key of keys) expect((result.store.get(key) as unknown[]).length).toBeGreaterThan(0);
    });

    it('rewrites the explore categories with the data spelling and refuses a wrong sort with a correction', async () => {
        const wrong = selection([{ module: 'explore', params: { groupBy: 'none', sortBy: 'avgRating' } }], 'en');
        const right = selection([{ module: 'explore', params: { groupBy: 'none', sortBy: 'rating' } }], 'en');
        const { result, llm } = await plan('Best rated restaurants?', [wrong, right], ny);
        expect(llm.requests.at(-1)!.messages.at(-1)?.content).toContain('needs a grouping');
        expect(result.runs[0]?.params).toEqual(expect.objectContaining({ sortBy: 'rating' }));
    });
});

describe('numbers of the question (009 real runs)', () => {
    const question = 'Restaurants with at least 1,000 reviews and a rating below 4.5, most reviewed first';
    const without = selection([{ module: 'explore', params: { reviews: { atLeast: 1000 }, sortBy: 'reviews' } }], 'en');
    const withRating = selection(
        [{ module: 'explore', params: { reviews: { atLeast: 1000 }, rating: { below: 4.5 }, sortBy: 'reviews' } }],
        'en',
    );

    it('asks once more when a number is left out, and takes the corrected choice', async () => {
        const { result, llm } = await plan(question, [without, withRating], ny);
        expect(result.origin).toBe('llm-corrected');
        expect(result.runs[0]?.params).toMatchObject({ rating: { below: 4.5 } });
        expect(result.notes.map((n) => n.code)).not.toContain('question-number-unused');
        expect(llm.steps()).toEqual(['select', 'params', 'params']);
        expect(llm.requests[2]?.messages.at(-1)?.content).toContain('"4.5"');
    });

    it('keeps the first choice with a note when the correction still leaves it out', async () => {
        const { result } = await plan(question, [without, without], ny);
        expect(result.origin).toBe('llm');
        const n = result.notes.find((x) => x.code === 'question-number-unused');
        expect(n?.message).toMatch(/: 4\.5$/);
    });

    it('does not ask again when every number is used', async () => {
        const { llm } = await plan(question, [withRating], ny);
        expect(llm.steps()).toEqual(['select', 'params']);
    });
});

describe('two-step choice: corrections and fallbacks (spec 011, US3)', () => {
    const choice = (runs: { module: string; part: string }[], language = 'it') =>
        JSON.stringify({ runs, language, uncovered: [] });

    it('corrects step 1 once before any settings request', async () => {
        const { result, llm } = await plan('farmacie senza sito', [
            choice([{ module: 'quality', part: 'farmacie' }]),
            choice([{ module: 'leads', part: 'farmacie senza sito' }]),
            JSON.stringify({ categories: ['Farmacia'], gaps: ['noWebsite'] }),
        ]);
        expect(llm.steps()).toEqual(['select', 'select', 'params']);
        expect(llm.requests[1]!.messages.at(-1)?.content).toContain('Unknown module "quality"');
        expect(result.origin).toBe('llm-corrected');
        expect(result.runs[0]?.params).toMatchObject({ categories: ['Farmacia'] });
    });

    it('falls back to the default report when step 1 stays wrong', async () => {
        const wrong = choice([{ module: 'quality', part: 'x' }]);
        const { result, llm } = await plan('farmacie senza sito', [wrong, wrong]);
        expect(llm.steps()).toEqual(['select', 'select']);
        expect(result.origin).toBe('fallback');
        expect(result.notes.map((n) => n.code)).toEqual(['selection-fallback']);
    });

    it('corrects only the run with wrong settings, with its own errors, and keeps the other', async () => {
        const { result, llm, budget } = await plan('farmacie senza sito, e quante per CAP', [
            choice([
                { module: 'leads', part: 'farmacie senza sito' },
                { module: 'explore', part: 'quante farmacie per CAP' },
            ]),
            JSON.stringify({ categories: ['Farmacia'], gaps: ['noWebsite'] }),
            JSON.stringify({ categories: ['Farmacia'], groupBy: 'postalCode', sortBy: 'nope' }),
            JSON.stringify({ categories: ['Farmacia'], groupBy: 'postalCode' }),
        ]);
        expect(llm.requests.map((r) => [r.step, r.module ?? ''])).toEqual([
            ['select', ''],
            ['params', 'leads'],
            ['params', 'explore'],
            ['params', 'explore'],
        ]);
        const correction = llm.requests[3]!.messages.at(-1)!.content;
        expect(correction).toContain('explore');
        expect(correction).not.toContain('"leads"');
        expect(result.origin).toBe('llm-corrected');
        expect(result.runs.map((r) => r.module)).toEqual(['leads', 'explore']);
        expect(budget.usage().calls.map((c) => c.outcome)).toEqual(['accepted', 'accepted', 'rejected', 'accepted']);
    });

    it('skips a run whose settings stay wrong, with a note, and runs the others', async () => {
        const bad = JSON.stringify({ groupBy: 'postalCode', sortBy: 'nope' });
        const { result } = await plan('farmacie senza sito, e quante per CAP', [
            choice([
                { module: 'leads', part: 'farmacie senza sito' },
                { module: 'explore', part: 'quante farmacie per CAP' },
            ]),
            JSON.stringify({ categories: ['Farmacia'], gaps: ['noWebsite'] }),
            bad,
            bad,
        ]);
        expect(result.origin).toBe('llm');
        expect(result.runs.map((r) => r.module)).toEqual(['leads']);
        expect(result.notes.map((n) => n.code)).toEqual(['run-params-invalid']);
        // The note names the skipped analysis: English title in the summary message, module for the page.
        expect(result.notes[0]).toMatchObject({
            module: 'explore',
            message: 'This requested analysis could not be set up and is not shown: Explore: filter, group, sort',
        });
    });

    it('a settings request without an answer drops that run only', async () => {
        const { result } = await plan('farmacie senza sito, e quante per CAP', [
            choice([
                { module: 'leads', part: 'farmacie senza sito' },
                { module: 'explore', part: 'quante farmacie per CAP' },
            ]),
            JSON.stringify({ categories: ['Farmacia'] }),
            { error: 'http' },
        ]);
        expect(result.runs.map((r) => r.module)).toEqual(['leads']);
        expect(result.notes.map((n) => n.code)).toEqual(['run-params-invalid']);
    });

    it('no answer to any settings request gives the default report with the llm-unavailable note', async () => {
        const { result } = await plan('farmacie senza sito', [
            choice([{ module: 'leads', part: 'farmacie senza sito' }]),
            { error: 'timeout' },
        ]);
        expect(result.origin).toBe('fallback');
        expect(result.notes.map((n) => n.code)).toEqual(['llm-unavailable']);
    });

    it('keeps LAYOUT_RESERVE calls: runs left without a request use their defaults, with a note', async () => {
        const llm = new FakeLlm([
            choice([
                { module: 'leads', part: 'a' },
                { module: 'density', part: 'b' },
                { module: 'hours', part: 'c' },
                { module: 'explore', part: 'd' },
            ]),
            '{}',
            '{}',
        ]);
        // 5 calls in all: step 1, two settings requests, and the two kept for the layout.
        const budget = new CallBudget(llm, undefined, undefined, 5);
        const result = await planRuns({ question: 'x', places: mi.places, quality: mi.quality, catalog, budget });
        expect(llm.steps()).toEqual(['select', 'params', 'params']);
        expect(budget.remaining()).toBe(2);
        expect(result.runs.map((r) => r.module)).toEqual(['leads', 'density', 'hours', 'explore']);
        expect(result.runs.slice(2).every((r) => Object.keys(r.params).length > 0)).toBe(true);
        expect(result.notes.map((n) => [n.code, n.module])).toEqual([
            ['run-params-default', 'hours'],
            ['run-params-default', 'explore'],
        ]);
    });

    it('sends each settings request the part of its run and the other runs', async () => {
        const { llm } = await plan('farmacie senza sito, e quante per CAP', [
            choice([
                { module: 'leads', part: 'farmacie senza sito' },
                { module: 'explore', part: 'quante farmacie per CAP' },
            ]),
            '{}',
            JSON.stringify({ groupBy: 'postalCode' }),
        ]);
        const last = (i: number) => llm.requests[i]!.messages.at(-1)!.content;
        expect(last(1)).toContain('"part":"farmacie senza sito","others":[{"module":"explore"');
        expect(last(2)).toContain('"part":"quante farmacie per CAP","others":[{"module":"leads"');
        expect(llm.requests[1]!.jsonSchema).toMatchObject({ name: 'leads_params' });
        expect(llm.requests[2]!.jsonSchema).toMatchObject({ name: 'explore_params' });
    });
});

describe('numbers of the question with two runs (spec 011, research R6)', () => {
    const question = 'farmacie con almeno 50 recensioni senza sito, e quante per CAP';
    const choice = JSON.stringify({
        runs: [
            { module: 'leads', part: 'farmacie con almeno 50 recensioni senza sito' },
            { module: 'explore', part: 'quante farmacie per CAP' },
        ],
        language: 'it',
        uncovered: [],
    });

    it('asks again only the run whose part names the missing number', async () => {
        const { result, llm } = await plan(question, [
            choice,
            JSON.stringify({ categories: ['Farmacia'], gaps: ['noWebsite'] }),
            JSON.stringify({ categories: ['Farmacia'], groupBy: 'postalCode' }),
            JSON.stringify({ categories: ['Farmacia'], gaps: ['noWebsite'], minReviews: 50 }),
        ]);
        expect(llm.requests.map((r) => [r.step, r.module ?? '', r.messages.length])).toEqual([
            ['select', '', 3],
            ['params', 'leads', 4],
            ['params', 'explore', 4],
            ['params', 'leads', 6],
        ]);
        expect(llm.requests[3]!.messages.at(-1)!.content).toContain('"50"');
        expect(result.origin).toBe('llm-corrected');
        expect(result.runs[0]?.params).toMatchObject({ minReviews: 50 });
        expect(result.notes.map((n) => n.code)).not.toContain('question-number-unused');
    });
});
