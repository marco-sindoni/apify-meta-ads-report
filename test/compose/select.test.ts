import { describe, expect, it } from 'vitest';
import { countCategories } from '../../src/compose/categories.js';
import { checkSelection } from '../../src/compose/select/check.js';
import { createCatalog } from '../../src/modules/index.js';
import { selection } from './fake-llm.js';
import { fullProfile, milano, newYork, qualityFor } from '../modules/helpers.js';

const catalog = createCatalog();
const mi = milano();
const ny = newYork();
const ctxMi = { catalog, quality: mi.quality, categories: countCategories(mi.places) };
const ctxNy = { catalog, quality: ny.quality, categories: countCategories(ny.places) };

const errorsOf = (content: string, ctx = ctxMi) => {
    const result = checkSelection(content, ctx);
    if (result.ok) throw new Error('expected errors');
    return result.errors;
};

describe('selection check (FR-008, research R4)', () => {
    it('accepts a valid choice', () => {
        const result = checkSelection(
            selection([{ module: 'leads', params: { categories: ['Farmacia'], gaps: ['noWebsite'] } }], 'it'),
            ctxMi,
        );
        expect(result).toEqual({
            ok: true,
            selection: {
                runs: [
                    {
                        module: 'leads',
                        params: { categories: ['Farmacia'], gaps: ['noWebsite'] },
                        source: 'llm',
                    },
                ],
                language: 'it',
                uncovered: [],
            },
        });
    });

    it('accepts a JSON answer wrapped in a code fence', () => {
        expect(checkSelection('```json\n' + selection([{ module: 'leads' }]) + '\n```', ctxMi).ok).toBe(true);
    });

    it('matches categories case-insensitively and rewrites them as in the data (US1.2)', () => {
        const result = checkSelection(
            selection([{ module: 'leads', params: { categories: ['pizza restaurant'], gaps: ['unclaimed'] } }], 'it'),
            ctxNy,
        );
        expect(result.ok && result.selection.runs[0]?.params).toEqual({
            categories: ['Pizza restaurant'],
            gaps: ['unclaimed'],
        });
    });

    it('rejects text that is not JSON', () => {
        expect(errorsOf('Sure! I will use the leads module.')[0]?.code).toBe('format');
    });

    it('rejects a JSON with the wrong shape', () => {
        const [error] = errorsOf(JSON.stringify({ runs: 'leads', language: 'italian' }));
        expect(error?.code).toBe('format');
        expect(error?.message).toContain('language');
    });

    it('rejects no runs without an explanation', () => {
        expect(errorsOf(selection([]))[0]?.code).toBe('no-runs');
    });

    it('accepts no runs with uncovered parts (out of catalog)', () => {
        const result = checkSelection(selection([], 'it', [{ part: 'email', reason: 'not an analysis' }]), ctxMi);
        expect(result.ok && result.selection.runs).toEqual([]);
    });

    it('rejects more than 4 runs', () => {
        const runs = ['a', 'b', 'c', 'd', 'e'].map((x, i) => ({ module: 'leads', ...(i ? { as: `leads${x}` } : {}) }));
        expect(errorsOf(selection(runs)).map((e) => e.code)).toContain('too-many-runs');
    });

    it('rejects an unknown module with the catalog message', () => {
        const [error] = errorsOf(selection([{ module: 'quality' }]));
        expect(error).toMatchObject({ code: 'unknown-module', module: 'quality' });
        expect(error?.message).toContain('Modules in the catalog: leads, density');
    });

    it('rejects an unavailable module with the 001 reason', () => {
        const quality = qualityFor(fullProfile(), false, 'Too few reviews.');
        const [error] = errorsOf(selection([{ module: 'leads' }]), { ...ctxMi, quality });
        expect(error).toMatchObject({ code: 'module-unavailable' });
        expect(error?.message).toContain('Too few reviews.');
    });

    it('rejects invalid settings saying what is allowed', () => {
        const [error] = errorsOf(selection([{ module: 'leads', params: { topK: 99 } }]));
        expect(error?.code).toBe('invalid-params');
        expect(error?.message).toContain('topK');
    });

    it('rejects two runs with the same explicit name', () => {
        const errors = errorsOf(selection([{ module: 'leads' }, { module: 'leads', as: 'leads' }]));
        expect(errors.map((e) => e.code)).toContain('duplicate-run-id');
    });

    it('names a second unnamed run of a module itself (009 real runs)', () => {
        const result = checkSelection(
            selection([
                { module: 'explore' },
                { module: 'explore', params: { groupBy: 'postalCode' } },
                { module: 'explore', as: 'explore2' },
            ]),
            ctxMi,
        );
        // explore2 is taken by the second run, so the explicit third name now collides.
        expect(result.ok).toBe(false);
        const two = checkSelection(
            selection([{ module: 'explore' }, { module: 'explore', params: { groupBy: 'postalCode' } }]),
            ctxMi,
        );
        expect(two.ok && two.selection.runs.map((r) => r.as ?? r.module)).toEqual(['explore', 'explore2']);
    });

    it('rejects a category that is not in the data (US1.4)', () => {
        const errors = errorsOf(selection([{ module: 'leads', params: { categories: ['Palestra'] } }]));
        expect(errors[0]).toMatchObject({ code: 'category-not-found', category: 'Palestra' });
    });

    it('collects every error of one answer', () => {
        const errors = errorsOf(
            selection([
                { module: 'leads', params: { categories: ['Palestra'] } },
                { module: 'quality' },
                { module: 'leads', as: 'leads2', params: { topK: 0 } },
            ]),
        );
        expect(errors.map((e) => e.code).sort()).toEqual(['category-not-found', 'invalid-params', 'unknown-module']);
    });
});

describe('typed params in the structured output schema (spec 006, first real runs; spec 011: one module)', () => {
    it('lists every leads setting with its type, without defaults, none required', async () => {
        const { moduleParamsJsonSchema } = await import('../../src/compose/select/schema.js');
        const { leadsModule } = await import('../../src/modules/index.js');
        const format = moduleParamsJsonSchema('leads', leadsModule.paramsSchema);
        expect(format).toMatchObject({ name: 'leads_params', strict: false });
        const params = format.schema as {
            additionalProperties: boolean;
            properties: Record<string, Record<string, unknown>>;
            required?: string[];
        };
        expect(Object.keys(params.properties).sort()).toEqual(['categories', 'gaps', 'minReviews', 'topK']);
        expect(params.properties.gaps).toMatchObject({
            type: 'array',
            items: { type: 'string', enum: expect.arrayContaining(['noWebsite']) },
        });
        // Bounds stay out of the schema (011 latency probe): the catalog checks them after the answer.
        expect(params.properties.topK).toEqual({ type: 'integer', description: expect.any(String) });
        expect(JSON.stringify(params)).not.toContain('"default"');
        expect(params.required).toBeUndefined();
        expect(params.additionalProperties).toBe(false);
    });

    it('merges a setting declared differently by two modules with anyOf', async () => {
        const { paramsJsonSchema } = await import('../../src/compose/select/schema.js');
        const { z } = await import('zod');
        const merged = paramsJsonSchema([z.object({ k: z.number() }), z.object({ k: z.string(), j: z.boolean() })]) as {
            properties: Record<string, unknown>;
        };
        expect(merged.properties.k).toEqual({ anyOf: [{ type: 'number' }, { type: 'string' }] });
        expect(merged.properties.j).toEqual({ type: 'boolean' });
    });
});

describe('answers with nulls or settings of other modules (009 real runs)', () => {
    it('drops settings of other modules, empty texts and empty lists of an answer', () => {
        const answer = JSON.stringify({
            runs: [
                {
                    module: 'leads',
                    as: null,
                    params: {
                        categories: ['farmacia'],
                        gaps: ['noWebsite'],
                        days: [],
                        fromHour: 0,
                        groupBy: 'category',
                        nameContains: '',
                    },
                },
            ],
            language: 'it',
            uncovered: [],
        });
        const result = checkSelection(answer, ctxMi);
        expect(result.ok && result.selection.runs[0]?.params).toEqual({
            categories: ['Farmacia'],
            gaps: ['noWebsite'],
        });
    });

    it('reads null as "default" in an answer', () => {
        const answer = JSON.stringify({
            runs: [
                {
                    module: 'explore',
                    as: null,
                    params: {
                        categories: ['farmacia'],
                        rating: { atLeast: null, below: 4.5 },
                        reviews: { atLeast: null, below: null },
                        groupBy: null,
                        topK: null,
                    },
                },
            ],
            language: 'it',
            uncovered: [],
        });
        const result = checkSelection(answer, ctxMi);
        expect(result.ok && result.selection.runs[0]).toMatchObject({
            module: 'explore',
            params: { rating: { below: 4.5 } },
        });
        expect(result.ok && result.selection.runs[0]?.params).not.toHaveProperty('reviews');
        expect(result.ok && result.selection.runs[0]).not.toHaveProperty('as');
    });
});

describe('explore in the select step (spec 009, US3)', () => {
    it('checks excludeCategories against the list and rewrites them with the data spelling', () => {
        const ok = checkSelection(
            selection([{ module: 'explore', params: { excludeCategories: ['farmacia'], groupBy: 'postalCode' } }]),
            ctxMi,
        );
        expect(ok.ok && ok.selection.runs[0]?.params).toMatchObject({ excludeCategories: ['Farmacia'] });
        const errors = errorsOf(selection([{ module: 'explore', params: { excludeCategories: ['Palestra'] } }]));
        expect(errors[0]).toMatchObject({ code: 'category-not-found', category: 'Palestra' });
    });

    it('tells the composer to use explore only for filter, group or sort parts no other module answers', async () => {
        const { choiceMessages } = await import('../../src/compose/select/prompt.js');
        const { buildCategoryList } = await import('../../src/compose/categories.js');
        const system = choiceMessages('x', catalog.describe(mi.quality), buildCategoryList(mi.places, 40))[0]!.content;
        expect(system).toMatch(
            /"explore" only for parts that no other module answers and that are a filter, a grouping or a sort/,
        );
    });
});

describe('messages of the two steps (spec 011, research R2 and R4)', () => {
    it('step 1 sends the compact catalog: no settings, tables, aggregates or metrics', async () => {
        const { choiceMessages } = await import('../../src/compose/select/prompt.js');
        const { buildCategoryList } = await import('../../src/compose/categories.js');
        const [system, context, question] = choiceMessages(
            'quante farmacie per CAP?',
            catalog.describe(mi.quality),
            buildCategoryList(mi.places, 40),
        );
        expect(system?.content).toContain('"part"');
        const payload = JSON.parse(context!.content.slice(context!.content.indexOf('{')));
        expect(Object.keys(payload)).toEqual(['catalog', 'categories']);
        for (const module of payload.catalog.modules) {
            expect(Object.keys(module).sort()).toEqual(
                ['available', 'description', 'id', 'questions', 'title'].concat(module.reason ? ['reason'] : []).sort(),
            );
        }
        expect(question?.content).toContain('<user_question>"quante farmacie per CAP?"</user_question>');
    });

    it('step 2 sends one module, the categories, the question and the part with the other runs', async () => {
        const { paramsMessages } = await import('../../src/compose/select/prompt.js');
        const { buildCategoryList } = await import('../../src/compose/categories.js');
        const messages = paramsMessages(
            'farmacie senza sito, e quante per CAP',
            catalog.describe(mi.quality),
            buildCategoryList(mi.places, 40),
            {
                module: 'explore',
                part: 'quante farmacie per CAP',
                others: [{ module: 'leads', part: 'farmacie senza sito' }],
            },
        );
        const payload = JSON.parse(messages[1]!.content.slice(messages[1]!.content.indexOf('{')));
        expect(Object.keys(payload)).toEqual(['dataset', 'module', 'categories']);
        expect(payload.module.id).toBe('explore');
        expect(messages[2]?.content).toContain('<user_question>');
        expect(messages[3]?.content).toContain('<run_part>');
        expect(messages[3]?.content).toContain('"others":[{"module":"leads","part":"farmacie senza sito"}]');
    });

    it('both steps stay under their caps with the full category list on both fixtures, without reduction (FR-015)', async () => {
        const { choiceMessages, paramsMessages } = await import('../../src/compose/select/prompt.js');
        const { buildCategoryList } = await import('../../src/compose/categories.js');
        const { COMPOSE_CONFIG } = await import('../../src/compose/config.js');
        const { estimateTokens } = await import('../../src/modules/index.js');
        const question = 'Restaurants with at least 1,000 reviews and a rating below 4.5, most reviewed first';
        for (const data of [mi, ny]) {
            const list = buildCategoryList(data.places, COMPOSE_CONFIG.CATEGORY_LIST_LIMIT);
            const description = catalog.describe(data.quality);
            expect(estimateTokens(choiceMessages(question, description, list))).toBeLessThanOrEqual(
                COMPOSE_CONFIG.SELECT_INPUT_CAP,
            );
            const others = catalog.moduleIds().map((module) => ({ module, part: question }));
            for (const module of catalog.moduleIds()) {
                const messages = paramsMessages(question, description, list, { module, part: question, others });
                expect(estimateTokens(messages)).toBeLessThanOrEqual(COMPOSE_CONFIG.PARAMS_INPUT_CAP);
            }
        }
    });
});

describe('checks of the two steps (spec 011, research R5)', () => {
    it('step 1: accepts modules with their parts and refuses unknown or unavailable modules', async () => {
        const { checkChoice } = await import('../../src/compose/select/check.js');
        const ok = checkChoice(
            JSON.stringify({ runs: [{ module: 'leads', part: 'senza sito' }], language: 'it', uncovered: [] }),
            ctxMi,
        );
        expect(ok).toEqual({
            ok: true,
            choice: { runs: [{ module: 'leads', part: 'senza sito' }], language: 'it', uncovered: [] },
        });
        const bad = checkChoice(
            JSON.stringify({ runs: [{ module: 'quality', part: 'x' }], language: 'it', uncovered: [] }),
            ctxMi,
        );
        expect(!bad.ok && bad.errors.map((e) => e.code)).toEqual(['unknown-module']);
        const quality = qualityFor(fullProfile(), false, 'Too few reviews.');
        const off = checkChoice(
            JSON.stringify({ runs: [{ module: 'leads', part: 'x' }], language: 'it', uncovered: [] }),
            { ...ctxMi, quality },
        );
        expect(!off.ok && off.errors[0]).toMatchObject({ code: 'module-unavailable', module: 'leads' });
        expect(checkChoice('not json', ctxMi).ok).toBe(false);
        expect(
            checkChoice(JSON.stringify({ runs: [{ module: 'leads' }], language: 'it', uncovered: [] }), ctxMi).ok,
        ).toBe(false);
    });

    it('step 1: cuts a long part to the generated-text cap', async () => {
        const { checkChoice } = await import('../../src/compose/select/check.js');
        const { COMPOSE_CONFIG } = await import('../../src/compose/config.js');
        const long = 'x'.repeat(1000);
        const result = checkChoice(
            JSON.stringify({ runs: [{ module: 'leads', part: long }], language: 'en', uncovered: [] }),
            ctxMi,
        );
        expect(result.ok && result.choice.runs[0]!.part.length).toBe(COMPOSE_CONFIG.MAX_GENERATED_CHARS);
    });

    it('step 2: keeps the module own settings, rewrites categories and refuses invalid settings', async () => {
        const { checkRunParams } = await import('../../src/compose/select/check.js');
        const ok = checkRunParams(
            'leads',
            JSON.stringify({ categories: ['farmacia'], gaps: ['noWebsite'], groupBy: 'category', days: [] }),
            ctxMi,
        );
        expect(ok).toEqual({ ok: true, params: { categories: ['Farmacia'], gaps: ['noWebsite'] } });
        const bad = checkRunParams('leads', JSON.stringify({ categories: ['Palestra'], topK: 0 }), ctxMi);
        expect(!bad.ok && bad.errors.map((e) => e.code).sort()).toEqual(['category-not-found', 'invalid-params']);
        expect(checkRunParams('leads', '[1, 2]', ctxMi).ok).toBe(false);
    });

    it('names a second run of the same module', async () => {
        const { assembleRuns } = await import('../../src/compose/select/check.js');
        const { runs } = assembleRuns([
            { module: 'explore', params: {} },
            { module: 'explore', params: {} },
            { module: 'explore', params: {} },
        ]);
        expect(runs.map((r) => r.as ?? r.module)).toEqual(['explore', 'explore2', 'explore3']);
    });
});
