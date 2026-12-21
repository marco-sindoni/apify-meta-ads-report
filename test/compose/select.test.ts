import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { buildAdvertiserList, countAdvertisers } from '../../src/compose/advertisers.js';
import { COMPOSE_CONFIG } from '../../src/compose/config.js';
import {
    assembleRuns,
    checkChoice,
    checkRunParams,
    checkSelection,
    type SelectionContext,
} from '../../src/compose/select/check.js';
import { choiceMessages, paramsMessages } from '../../src/compose/select/prompt.js';
import { moduleParamsJsonSchema, paramsJsonSchema } from '../../src/compose/select/schema.js';
import { createCatalog, estimateTokens } from '../../src/modules/index.js';
import { makeAd } from '../modules/helpers.js';
import { selection } from './fake-llm.js';
import { english, italian } from './helpers.js';

const catalog = createCatalog();
const ctx: SelectionContext = { catalog, quality: italian.quality, advertisers: countAdvertisers(italian.ads) };
const noAudience: SelectionContext = {
    ...ctx,
    quality: {
        ...italian.quality,
        modules: { ...italian.quality.modules, audience: { available: false, reason: 'No reach data.' } },
    },
};

const errorsOf = (content: string, context = ctx) => {
    const result = checkSelection(content, context);
    if (result.ok) throw new Error('expected errors');
    return result.errors;
};

describe('advertiser list', () => {
    it('counts pages case-insensitively and lists those with most ads first, marked untrusted', () => {
        const ads = ['Beta', 'alpha', 'beta ', 'Gamma'].map((advertiserName) => makeAd({ advertiserName }));
        expect(countAdvertisers(ads).get('beta')).toEqual({ name: 'Beta', ads: 2 });
        expect(buildAdvertiserList(ads, 2)).toEqual({
            advertisers: [
                { name: { untrusted: 'Beta' }, ads: 2 },
                { name: { untrusted: 'Gamma' }, ads: 1 },
            ],
            total: 3,
            partial: true,
        });
    });
});

describe('selection check', () => {
    it('accepts a valid choice, also in a code fence, and rewrites names with the data spelling', () => {
        const answer = selection([{ module: 'longevity', params: { advertisers: [' gymSHARK '], minDays: 60 } }]);
        for (const content of [answer, `\`\`\`json\n${answer}\n\`\`\``]) {
            expect(checkSelection(content, ctx)).toEqual({
                ok: true,
                selection: {
                    runs: [{ module: 'longevity', params: { advertisers: ['Gymshark'], minDays: 60 }, source: 'llm' }],
                    uncovered: [],
                },
            });
        }
    });

    it('rejects text that is not JSON, a wrong shape and no runs without an explanation', () => {
        expect(errorsOf('Sure! I will use the longevity module.')[0]?.code).toBe('format');
        expect(errorsOf(JSON.stringify({ runs: 'longevity' }))[0]).toMatchObject({
            code: 'format',
            message: expect.stringContaining('runs'),
        });
        expect(errorsOf(selection([]))[0]?.code).toBe('no-runs');
        expect(checkSelection(selection([], [{ part: 'spend', reason: 'not in the data' }]), ctx).ok).toBe(true);
    });

    it('rejects more than the allowed runs', () => {
        const runs = Array.from({ length: COMPOSE_CONFIG.MAX_RUNS + 1 }, () => ({ module: 'explore' }));
        expect(errorsOf(selection(runs)).map((e) => e.code)).toContain('too-many-runs');
    });

    it('rejects unknown and unavailable modules with the messages of the catalog', () => {
        expect(errorsOf(selection([{ module: 'spend' }]))[0]).toMatchObject({
            code: 'unknown-module',
            message: expect.stringContaining('Modules in the catalog: advertisers, longevity'),
        });
        expect(errorsOf(selection([{ module: 'audience' }]), noAudience)[0]).toMatchObject({
            code: 'module-unavailable',
            message: expect.stringContaining('No reach data.'),
        });
    });

    it('collects every error of one answer', () => {
        const errors = errorsOf(
            selection([
                { module: 'longevity', params: { advertisers: ['Nobody'] } },
                { module: 'spend' },
                { module: 'longevity', as: 'longevity2', params: { topK: 999 } },
            ]),
        );
        expect(errors.map((e) => e.code).sort()).toEqual(['advertiser-not-found', 'invalid-params', 'unknown-module']);
        expect(errors.find((e) => e.code === 'advertiser-not-found')?.advertiser).toBe('Nobody');
    });

    it('names a second run of a module itself; refuses the same explicit name', () => {
        const runs = assembleRuns(Array.from({ length: 3 }, () => ({ module: 'explore' as const, params: {} }))).runs;
        expect(runs.map((r) => r.as ?? r.module)).toEqual(['explore', 'explore2', 'explore3']);
        const errors = errorsOf(selection([{ module: 'explore' }, { module: 'explore', as: 'explore' }]));
        expect(errors.map((e) => e.code)).toContain('duplicate-run-id');
    });

    it('reads null, empty texts and empty lists as "default" and drops settings of other modules', () => {
        const answer = JSON.stringify({
            runs: [
                {
                    module: 'longevity',
                    as: null,
                    params: {
                        advertisers: ['gymshark'],
                        minDays: null,
                        groupBy: 'offer',
                        formats: [],
                        textContains: '',
                    },
                },
            ],
            uncovered: [],
        });
        const result = checkSelection(answer, ctx);
        expect(result.ok && result.selection.runs[0]).toEqual({
            module: 'longevity',
            params: { advertisers: ['Gymshark'] },
            source: 'llm',
        });
    });
});

describe('checks of the two steps', () => {
    const choice = (module: string, part?: string) =>
        JSON.stringify({ runs: [{ module, ...(part === undefined ? {} : { part }) }], uncovered: [] });

    it('step 1 accepts modules with their parts (cut to the cap) and refuses unknown or unavailable modules', () => {
        expect(checkChoice(choice('longevity', 'x'.repeat(1000)), ctx)).toEqual({
            ok: true,
            choice: {
                runs: [{ module: 'longevity', part: 'x'.repeat(COMPOSE_CONFIG.MAX_GENERATED_CHARS) }],
                uncovered: [],
            },
        });
        const unknown = checkChoice(choice('spend', 'x'), ctx);
        expect(!unknown.ok && unknown.errors.map((e) => e.code)).toEqual(['unknown-module']);
        const off = checkChoice(choice('audience', 'x'), noAudience);
        expect(!off.ok && off.errors[0]?.code).toBe('module-unavailable');
        expect(checkChoice('not json', ctx).ok).toBe(false);
        expect(checkChoice(choice('longevity'), ctx).ok).toBe(false);
    });

    it('step 2 keeps the module own settings and refuses invalid ones', () => {
        expect(checkRunParams('longevity', '{"advertisers":["GYMSHARK"],"groupBy":"offer"}', ctx)).toEqual({
            ok: true,
            params: { advertisers: ['Gymshark'] },
        });
        const bad = checkRunParams('longevity', '{"advertisers":["Nobody"],"topK":0}', ctx);
        expect(!bad.ok && bad.errors.map((e) => e.code).sort()).toEqual(['advertiser-not-found', 'invalid-params']);
        expect(checkRunParams('longevity', '[1, 2]', ctx).ok).toBe(false);
    });
});

describe('typed params in the structured output schema', () => {
    it('lists every setting with its type, without defaults or bounds, none required', () => {
        const format = moduleParamsJsonSchema('longevity', catalog.declaration('longevity').paramsSchema);
        expect(format).toMatchObject({ name: 'longevity_params', strict: false });
        const schema = format.schema as { properties: Record<string, unknown>; required?: string[] };
        expect(Object.keys(schema.properties).sort()).toEqual(['advertisers', 'minDays', 'topK']);
        expect(schema.properties.topK).toEqual({ type: 'integer', description: expect.any(String) });
        expect(JSON.stringify(schema)).not.toContain('"default"');
        expect(schema.required).toBeUndefined();
    });

    it('merges a setting declared differently by two modules with anyOf', () => {
        const merged = paramsJsonSchema([z.object({ k: z.number() }), z.object({ k: z.string(), j: z.boolean() })]) as {
            properties: Record<string, unknown>;
        };
        expect(merged.properties).toEqual({
            k: { anyOf: [{ type: 'number' }, { type: 'string' }] },
            j: { type: 'boolean' },
        });
    });
});

describe('messages of the two steps', () => {
    const question = 'Video ads running for at least 60 days with free shipping, longest first';
    const payload = (content: string) => JSON.parse(content.slice(content.indexOf('{')));

    it('step 1 sends the compact catalog: no settings, tables, aggregates or metrics', () => {
        const [system, context, asked] = choiceMessages(
            question,
            catalog.describe(italian.quality),
            buildAdvertiserList(italian.ads),
        );
        expect(system?.content).toContain(
            'Use "explore" for a list, a grouping or a sort of ads that no other module answers',
        );
        const sent = payload(context!.content);
        expect(Object.keys(sent)).toEqual(['catalog', 'advertisers']);
        for (const module of sent.catalog.modules)
            expect(Object.keys(module)).toEqual(['id', 'title', 'description', 'questions', 'available']);
        expect(asked?.content).toContain(`<user_question>${JSON.stringify(question)}</user_question>`);
    });

    it('step 2 sends one module, the advertisers, the question and the part with the other runs', () => {
        const messages = paramsMessages(question, catalog.describe(italian.quality), buildAdvertiserList(italian.ads), {
            module: 'explore',
            part: 'video ads',
            others: [{ module: 'longevity', part: 'longest first' }],
        });
        const sent = payload(messages[1]!.content);
        expect(Object.keys(sent)).toEqual(['dataset', 'module', 'advertisers']);
        expect(sent.module.id).toBe('explore');
        expect(messages[3]?.content).toContain('"others":[{"module":"longevity","part":"longest first"}]');
    });

    it('both steps stay under their caps with a full advertiser list', () => {
        const ads = [
            ...english.ads,
            ...Array.from({ length: 40 }, (_, i) => makeAd({ advertiserName: `Advertiser with a long name ${i}` })),
        ];
        const list = buildAdvertiserList(ads, COMPOSE_CONFIG.ADVERTISER_LIST_LIMIT);
        const description = catalog.describe(english.quality);
        expect(estimateTokens(choiceMessages(question, description, list))).toBeLessThanOrEqual(
            COMPOSE_CONFIG.SELECT_INPUT_CAP,
        );
        const others = catalog.moduleIds().map((module) => ({ module, part: question }));
        for (const module of catalog.moduleIds()) {
            const messages = paramsMessages(question, description, list, { module, part: question, others });
            expect(estimateTokens(messages), module).toBeLessThanOrEqual(COMPOSE_CONFIG.PARAMS_INPUT_CAP);
        }
    });
});
