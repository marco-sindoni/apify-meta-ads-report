import { describe, expect, it } from 'vitest';
import { FALLBACK_TEXTS } from '../../src/compose/layout/fallback-texts.js';
import { buildFallbackLayout } from '../../src/compose/layout/fallback.js';
import { DIGIT } from '../../src/compose/layout/placeholders.js';
import { validateLayout } from '../../src/compose/layout/validate.js';
import type { ExecutedRun } from '../../src/compose/types.js';
import type { AcceptedResult } from '../../src/data/types.js';
import { createCatalog, MVP_MODULES } from '../../src/modules/index.js';
import { createResultStore } from '../../src/modules/store.js';
import { curious, official } from '../modules/helpers.js';

const catalog = createCatalog();

function execute(data: AcceptedResult, requests: { module: string; params?: object; as?: string }[]) {
    const store = createResultStore();
    const runs = requests.map((r): ExecutedRun => {
        const outcome = catalog.run(r, data.ads, data.quality, store);
        if (outcome.status !== 'ok') throw new Error(outcome.message);
        return {
            runId: outcome.runId,
            module: r.module as ExecutedRun['module'],
            params: store.params(outcome.runId),
            source: 'default',
        };
    });
    const build = (language?: string) => buildFallbackLayout(runs, store, catalog, language);
    const errors = (language: string) => {
        const result = validateLayout(build(language), store, catalog, { language, standard: true });
        return result.ok ? [] : result.errors;
    };
    return { store, runs, build, errors };
}

const every = (data: AcceptedResult) =>
    MVP_MODULES.map((m) => m.id)
        .filter((id) => data.quality.modules[id]?.available)
        .map((module) => ({ module }));

describe('standard layout built by code', () => {
    it.each([
        ['every module on 19 pages', curious('it'), every(curious('it'))],
        ['another scraper format without reach', official('it'), every(official('it'))],
        ['an empty result', curious('it'), [{ module: 'longevity', params: { minDays: 3000 } }]],
        [
            'two runs of one module',
            curious('it'),
            [
                { module: 'explore', params: { groupBy: 'format' } },
                { module: 'explore', params: { formats: ['video'] }, as: 'explore2' },
            ],
        ],
    ])('is valid in both languages: %s', (_name, data, requests) => {
        const { errors } = execute(data, requests);
        expect(errors('it')).toEqual([]);
        expect(errors('en')).toEqual([]);
    });

    it('is valid and deterministic without runs too', () => {
        const store = createResultStore();
        expect(validateLayout(buildFallbackLayout([], store, catalog), store).ok).toBe(true);
        const requests = every(curious());
        expect(execute(curious(), requests).build()).toBe(execute(curious(), requests).build());
    });

    it('shows the headline metrics and the declared tables, with the link of each ad', () => {
        const { build } = execute(curious(), [{ module: 'longevity' }]);
        const program = build();
        for (const metric of ['activeAds', 'longestDays', 'over90Share'])
            expect(program).toContain(`{{longevity.metrics.${metric}}}`);
        expect(program).toContain('"longevity.ads"');
        expect(program).toContain('"longevity.byAdvertiser"');
        expect(program).toMatch(/Table\(\[.*\.text\).*\.libraryUrl\)/);
    });

    it('draws the declared charts', () => {
        expect(execute(curious(), [{ module: 'calendar' }]).build()).toMatch(/BarChart\(\w+\.period, \[Series\(/);
        expect(execute(curious(), [{ module: 'messaging' }]).build()).toMatch(/HorizontalBarChart\(\w+\.label/);
    });

    it('explore: the groups when grouped, the ads when not, never the internal table', () => {
        const grouped = execute(curious(), [{ module: 'explore', params: { groupBy: 'offer' } }]).build();
        expect(grouped).toContain('explore.groups');
        const list = execute(curious(), [{ module: 'explore', params: { minDays: 60 } }]).build();
        expect(list).toContain('explore.ads');
        expect(list).not.toContain('explore.groups');
        expect(grouped + list).not.toContain('explore.matches');
    });

    it('shows the notes of an empty result', () => {
        const { build } = execute(curious(), [{ module: 'longevity', params: { minDays: 3000 } }]);
        expect(build()).toContain('longevity.notes');
    });
});

describe('standard texts', () => {
    it('headline labels have no digits and at most four metrics, all declared', () => {
        for (const module of MVP_MODULES) {
            const headline = module.headline ?? [];
            expect(headline.length).toBeLessThanOrEqual(4);
            for (const h of headline) {
                expect(DIGIT.test(h.label)).toBe(false);
                expect(module.metrics.map((m) => m.name)).toContain(h.metric);
            }
        }
    });

    it('has Italian texts for every title, headline, aggregate, table and column of every module', () => {
        for (const m of MVP_MODULES) {
            const texts = FALLBACK_TEXTS.it.modules?.[m.id];
            expect(texts?.title, m.id).toBeTruthy();
            for (const h of m.headline ?? []) expect(texts!.headline[h.metric], `${m.id} ${h.metric}`).toBeTruthy();
            for (const a of m.aggregates) expect(texts!.aggregates[a], `${m.id} ${a}`).toBeTruthy();
            for (const t of catalog.declaration(m.id).tables.filter((x) => !x.internal)) {
                expect(texts!.tables[t.name], `${m.id} ${t.name}`).toBeTruthy();
                for (const c of t.columns)
                    expect(FALLBACK_TEXTS.it.columns[c.name], `${m.id} ${t.name}.${c.name}`).toBeTruthy();
            }
        }
    });

    it('the Italian layout has no English titles', () => {
        const program = execute(curious('it'), every(curious('it'))).build('it');
        for (const m of MVP_MODULES) expect(program).not.toContain(`"${m.title}"`);
        expect(program).not.toMatch(/"(Notes|Ads|Advertiser|Running ads)"/);
    });
});
