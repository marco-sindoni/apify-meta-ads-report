import { describe, expect, it } from 'vitest';
import { compose, validateLayout, type ComposeInput } from '../../src/compose/index.js';
import { createCatalog } from '../../src/modules/index.js';
import { FakeLlm, selection, type Scripted } from './fake-llm.js';
import { milano, newYork } from '../modules/helpers.js';
import { BAD_LAYOUT, EXPLORE_LIST_LAYOUT, GOOD_LAYOUT, GOOD_LAYOUT_EN } from './layouts.js';
import type { AcceptedResult } from '../../src/data/types.js';

const mi = milano();
const ny = newYork();
const silent = { info: () => undefined };

async function run(
    script: Scripted[],
    question?: string,
    data: AcceptedResult = mi,
    extra: Partial<ComposeInput> = {},
) {
    const llm = new FakeLlm(script);
    const composition = await compose({
        ...(question === undefined ? {} : { question }),
        places: data.places,
        quality: data.quality,
        llm,
        logger: silent,
        ...extra,
    });
    return { composition, llm };
}

const farmacie = selection([{ module: 'leads', params: { categories: ['Farmacia'], gaps: ['noWebsite'] } }], 'it');

describe('compose (US2, contracts/compose.md)', () => {
    it('question → select → layout accepted', async () => {
        const { composition, llm } = await run([farmacie, GOOD_LAYOUT], 'farmacie senza sito web');
        expect(llm.steps()).toEqual(['select', 'params', 'layout']);
        expect(composition.origin).toEqual({ selection: 'llm', layout: 'llm' });
        expect(composition.language).toBe('it');
        expect(composition.runs.map((r) => r.runId)).toEqual(['leads']);
        expect(composition.layout).toEqual({
            program: GOOD_LAYOUT,
            dataKeys: ['leads.all'],
            placeholders: ['leads.metrics.leadCount'],
        });
        expect(composition.notes).toEqual([]);
        expect(composition.usage.calls.map((c) => [c.step, c.attempt, c.outcome])).toEqual([
            ['select', 1, 'accepted'],
            ['params', 1, 'accepted'],
            ['layout', 1, 'accepted'],
        ]);
    });

    it('sends the layout context: language, runs, data keys, placeholders and components', async () => {
        const { llm } = await run([farmacie, GOOD_LAYOUT], 'farmacie senza sito web');
        const request = llm.requests[2]!;
        expect(request.step).toBe('layout');
        expect(request.jsonSchema).toBeUndefined();
        const [system, context, question] = request.messages;
        expect(system?.content).toContain('get_report_data');
        expect(system?.content).toContain('TextContent(');
        const payload = JSON.parse(context!.content.slice(context!.content.indexOf('{')));
        expect(payload.language).toBe('it');
        expect(payload.runs[0]).toMatchObject({ runId: 'leads', module: 'leads', title: 'Lead priorities' });
        expect(payload.runs[0].package.selection.length).toBeGreaterThan(0);
        expect(payload.dataKeys).toContainEqual(
            expect.objectContaining({ key: 'leads.all', type: 'table', columns: expect.arrayContaining(['name']) }),
        );
        expect(payload.placeholders).toContainEqual({ key: 'leads.metrics.leadCount', description: 'Leads found' });
        expect(payload.placeholders).toContainEqual(expect.objectContaining({ key: 'leads.params.minReviews' }));
        expect(question?.content).toContain('<user_question>"farmacie senza sito web"</user_question>');
    });

    it('corrects the layout once, sending back the answer and the errors', async () => {
        const { composition, llm } = await run([farmacie, BAD_LAYOUT, GOOD_LAYOUT], 'farmacie senza sito web');
        expect(composition.origin).toEqual({ selection: 'llm', layout: 'llm-corrected' });
        const second = llm.requests[3]!.messages;
        expect(second.at(-2)).toEqual({ role: 'assistant', content: BAD_LAYOUT });
        expect(second.at(-1)?.content).toContain('digits');
        expect(composition.usage.calls.map((c) => c.outcome)).toEqual(['accepted', 'accepted', 'rejected', 'accepted']);
    });

    it('falls back to the code layout after two wrong layouts (US2.4)', async () => {
        const { composition, llm } = await run([farmacie, BAD_LAYOUT, BAD_LAYOUT], 'farmacie senza sito web');
        expect(llm.requests).toHaveLength(4);
        expect(composition.origin).toEqual({ selection: 'llm', layout: 'fallback' });
        expect(composition.notes.map((n) => n.code)).toEqual(['layout-fallback']);
        expect(composition.layout?.program).toContain('Contatti prioritari'); // Italian question → Italian fallback (008 review);
    });

    it.each([
        ['accepted', [farmacie, GOOD_LAYOUT]],
        ['corrected', [farmacie, BAD_LAYOUT, GOOD_LAYOUT]],
        ['fallback', [farmacie, BAD_LAYOUT, BAD_LAYOUT]],
        ['llm error', [farmacie, { error: 'http' }]],
    ] as [string, Scripted[]][])(
        'returns a layout that passes validateLayout on its store (%s)',
        async (_n, script) => {
            const { composition } = await run(script, 'farmacie senza sito web');
            expect(composition.layout).toBeDefined();
            const check = validateLayout(composition.layout!.program, composition.store);
            expect(check).toEqual({ ok: true, ...composition.layout });
        },
    );

    it('is deterministic with the same answers (contract guarantee 6)', async () => {
        const strip = (c: Awaited<ReturnType<typeof compose>>) => ({
            ...c,
            store: c.store.keys().map((k) => [k, c.store.get(k)]),
            usage: { ...c.usage, calls: c.usage.calls.map((x) => ({ ...x, durationMs: 0 })) },
        });
        const a = await run([farmacie, BAD_LAYOUT, GOOD_LAYOUT], 'farmacie senza sito web');
        const b = await run([farmacie, BAD_LAYOUT, GOOD_LAYOUT], 'farmacie senza sito web');
        expect(strip(a.composition)).toEqual(strip(b.composition));
    });

    it('works on the New York fixture with an English question', async () => {
        const { composition } = await run(
            [selection([{ module: 'leads', params: { categories: ['pizza restaurant'] } }], 'en'), GOOD_LAYOUT_EN],
            'pizza places without a website',
            ny,
        );
        expect(composition.origin).toEqual({ selection: 'llm', layout: 'llm' });
        expect(composition.runs[0]?.params).toMatchObject({ categories: ['Pizza restaurant'] });
    });

    it('a subtitle in another language than the report never reaches the page (spec 012)', async () => {
        const layout = GOOD_LAYOUT.replace(
            'CardHeader("Farmacie senza sito web")',
            'CardHeader("Farmacie senza sito web", "Leads found")',
        );
        const { composition } = await run([farmacie, layout], 'farmacie senza sito web');
        expect(composition.origin.layout).toBe('llm-repaired');
        expect(composition.layout?.program).not.toContain('Leads found');
        expect(composition.layoutRepairs?.kinds).toEqual(['text-dropped']);
    });

    it('a question in another language than Italian or English gets an English report (Marco, 2026-12-19)', async () => {
        const { composition, llm } = await run(
            [selection([{ module: 'leads', params: { categories: ['pizza restaurant'] } }], 'es'), GOOD_LAYOUT_EN],
            'pizzerías sin sitio web',
            ny,
        );
        expect(composition.language).toBe('en');
        expect(composition.origin.layout).toBe('llm');
        const layoutContext = llm.requests.find((r) => r.step === 'layout')!.messages[1]!.content;
        expect(layoutContext).toContain('"language":"en"');
    });

    it('uses the catalog it is given', async () => {
        const { composition } = await run([farmacie, GOOD_LAYOUT], 'farmacie', mi, { catalog: createCatalog() });
        expect(composition.origin.layout).toBe('llm');
    });
});

describe('errorPlace (logged with rejected layouts, 008 real runs)', () => {
    it('keeps the component and prop of the message, never the text', async () => {
        const { errorPlace } = await import('../../src/compose/compose.js');
        expect(
            errorPlace({ code: 'digits-in-text', message: 'TextContent.text contains digits: write every number…' }),
        ).toBe('digits-in-text@TextContent.text');
        expect(errorPlace({ code: 'missing-root', message: 'The program has no root.' })).toBeUndefined();
        expect(errorPlace({ code: 'parse-error', message: 'Unexpected "Le 5 farmacie"' })).toBeUndefined();
    });
});

describe('diagnostic log lines (009 real runs)', () => {
    it('errorPlace names the component of an argument count error', async () => {
        const { errorPlace } = await import('../../src/compose/compose.js');
        expect(
            errorPlace({ code: 'parse-error', message: 'CardHeader takes 2 arg(s), got 9 (7 excess dropped)' }),
        ).toBe('parse-error@CardHeader');
    });

    it('logs a refused choice with codes and our messages, never categories', async () => {
        const lines: { message: string; data?: Record<string, unknown> }[] = [];
        const logger = { info: (message: string, data?: Record<string, unknown>) => lines.push({ message, data }) };
        const refused = selection(
            [
                {
                    module: 'explore',
                    params: { categories: ['Nonexistent <b>'], groupBy: 'category', sortBy: 'reviews' },
                },
            ],
            'en',
        );
        const fixed = selection(
            [{ module: 'explore', params: { groupBy: 'none', sortBy: 'reviews', rating: { below: 4.5 } } }],
            'en',
        );
        await run([refused, fixed, EXPLORE_LIST_LAYOUT], 'most reviewed', ny, { logger });
        const line = lines.find((l) => l.message === 'Selection rejected');
        expect(line?.data).toMatchObject({ attempt: 1 });
        expect(line?.data?.errors).toEqual(expect.arrayContaining(['category-not-found']));
        expect(JSON.stringify(line?.data)).not.toContain('Nonexistent');
    });

    it('does not offer tables or aggregates that are empty by design', async () => {
        const { describeKeys } = await import('../../src/compose/layout/prompt.js');
        const catalog = createCatalog();
        const { createResultStore } = await import('../../src/modules/store.js');
        const store = createResultStore();
        const outcome = catalog.run(
            { module: 'explore', params: { categories: ['Farmacia'], groupBy: 'postalCode' } },
            mi.places,
            mi.quality,
            store,
        );
        if (!('runId' in outcome)) throw new Error('explore refused');
        const runs = [
            {
                runId: outcome.runId,
                module: 'explore' as const,
                params: store.params(outcome.runId),
                source: 'llm' as const,
            },
        ];
        const keys = describeKeys(runs, store, catalog).dataKeys.map((k) => k.key);
        expect(keys).toContain('explore.groups');
        expect(keys).toContain('explore.byGroup');
        expect(keys).not.toContain('explore.places');
    });
});

describe('range settings of explore (009 real runs: grouped thresholds)', () => {
    it('are closed objects in the structured output and placeholders in the store', async () => {
        const { moduleParamsJsonSchema } = await import('../../src/compose/select/schema.js');
        const catalog = createCatalog();
        const params = moduleParamsJsonSchema('explore', catalog.declaration('explore').paramsSchema).schema as {
            properties: Record<string, { type?: string; properties?: object; additionalProperties?: boolean }>;
        };
        expect(params.properties.rating).toMatchObject({
            type: 'object',
            additionalProperties: false,
            properties: { atLeast: { type: 'number' }, below: { type: 'number' } },
        });
        const { createResultStore } = await import('../../src/modules/store.js');
        const store = createResultStore();
        catalog.run({ module: 'explore', params: { rating: { below: 4.5 } } }, ny.places, ny.quality, store);
        expect(store.get('explore.params.rating.below')).toBe(4.5);
        expect(store.numericKeys()).toContain('explore.params.rating.below');
    });
});
