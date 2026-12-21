import { describe, expect, it } from 'vitest';
import { buildFallbackLayout } from '../../src/compose/layout/fallback.js';
import { DIGIT } from '../../src/compose/layout/placeholders.js';
import { validateLayout } from '../../src/compose/layout/validate.js';
import type { ExecutedRun } from '../../src/compose/types.js';
import type { AcceptedResult } from '../../src/data/types.js';
import { createCatalog, MVP_MODULES } from '../../src/modules/index.js';
import { createResultStore } from '../../src/modules/store.js';
import { milano, newYork } from '../modules/helpers.js';

const catalog = createCatalog();

function runAll(data: AcceptedResult, requests: { params: object; as?: string }[]) {
    const store = createResultStore();
    const runs: ExecutedRun[] = requests.map((r) => {
        const outcome = catalog.run({ module: 'leads', ...r }, data.places, data.quality, store);
        if (outcome.status !== 'ok') throw new Error(outcome.message);
        return { runId: outcome.runId, module: 'leads', params: store.params(outcome.runId), source: 'default' };
    });
    return { store, runs };
}

describe('buildFallbackLayout (FR-017, research R9, SC-002)', () => {
    it.each([
        ['Milan', milano, [{ params: {} }]],
        ['New York', newYork, [{ params: {} }]],
        ['an empty result', milano, [{ params: { categories: ['Farmacia'], minReviews: 100000 } }]],
        ['two runs', newYork, [{ params: {} }, { params: { gaps: ['lowRating'] }, as: 'leadsLowRating' }]],
    ] as const)('passes validateLayout on %s', (_name, data, requests) => {
        const { store, runs } = runAll(data(), [...requests]);
        const program = buildFallbackLayout(runs, store, catalog);
        const result = validateLayout(program, store);
        expect(result.ok ? [] : result.errors).toEqual([]);
    });

    it('adds a map for tables with lat and lng (spec 005, FR-008)', () => {
        const { store, runs } = runAll(milano(), [{ params: {} }]);
        const program = buildFallbackLayout(runs, store, catalog);
        expect(program).toContain('raMapA = Card([CardHeader("Map"), PlaceMap(raTableAData)])');
        expect(program).toMatch(/^ra = Card\(\[.*raMapA.*\]\)$/m);
    });

    it('shows the headline metrics, the declared tables and the non-empty aggregates', () => {
        const { store, runs } = runAll(milano(), [{ params: {} }]);
        const result = validateLayout(buildFallbackLayout(runs, store, catalog), store);
        expect(result.ok && result.placeholders).toEqual([
            'leads.metrics.leadCount',
            'leads.metrics.noContact',
            'leads.metrics.noWebsite',
            'leads.metrics.unclaimed',
        ]);
        expect(result.ok && result.dataKeys).toEqual(['leads.all', 'leads.byCategory', 'leads.byGap']);
    });

    it('skips empty aggregates and shows the notes of an empty result', () => {
        const { store, runs } = runAll(milano(), [{ params: { minReviews: 100000 } }]);
        const program = buildFallbackLayout(runs, store, catalog);
        expect(program).not.toContain('leads.byCategory');
        expect(program).toContain('leads.notes');
    });

    it('is deterministic', () => {
        const a = runAll(newYork(), [{ params: {} }]);
        const b = runAll(newYork(), [{ params: {} }]);
        expect(buildFallbackLayout(a.runs, a.store, catalog)).toBe(buildFallbackLayout(b.runs, b.store, catalog));
    });

    it('builds an empty report without runs', () => {
        const store = createResultStore();
        expect(validateLayout(buildFallbackLayout([], store, catalog), store).ok).toBe(true);
    });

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
});

describe('fallback layout with density (spec 007)', () => {
    function withDensity(data: AcceptedResult) {
        const store = createResultStore();
        const runs: ExecutedRun[] = (['leads', 'density'] as const).map((module) => {
            const outcome = catalog.run({ module }, data.places, data.quality, store);
            if (outcome.status !== 'ok') throw new Error(outcome.message);
            return { runId: outcome.runId, module, params: store.params(outcome.runId), source: 'default' };
        });
        return { store, runs };
    }

    it('draws zone tables as ZoneMap with their zoneValue, never as PlaceMap, and passes validation', () => {
        for (const data of [milano(), newYork()]) {
            const { store, runs } = withDensity(data);
            const program = buildFallbackLayout(runs, store, catalog);
            expect(program).toContain('ZoneMap(rbTableAData, "score")');
            expect(program).toContain('ZoneMap(rbTableBData, "offer")');
            expect(program).not.toMatch(/PlaceMap\(rbTable/);
            expect(program).not.toContain('placeZones');
            const result = validateLayout(program, store);
            expect(result.ok ? [] : result.errors).toEqual([]);
        }
    });
});

describe('fallback layout with hours (spec 008)', () => {
    it('draws the week table only as a WeekGrid, keeps bands and coverers, and passes validation', () => {
        for (const data of [milano(), newYork()]) {
            const store = createResultStore();
            const outcome = catalog.run({ module: 'hours' }, data.places, data.quality, store);
            if (outcome.status !== 'ok') throw new Error(outcome.message);
            const runs: ExecutedRun[] = [
                { runId: outcome.runId, module: 'hours', params: store.params(outcome.runId), source: 'default' },
            ];
            const program = buildFallbackLayout(runs, store, catalog);
            expect(program).toContain('WeekGrid(raTableBData, "offerShare")');
            expect(program).not.toMatch(/Table\(\[Col\("Day"/);
            expect(program).toContain('Col("Band", raTableAData.band)');
            expect(program).toContain('PlaceMap(raTableCData)');
            expect(program).not.toContain('placeHours');
            const result = validateLayout(program, store);
            expect(result.ok ? [] : result.errors).toEqual([]);
        }
    });
});

describe('fallback layout with explore (spec 009)', () => {
    function withExplore(data: AcceptedResult, params: object) {
        const store = createResultStore();
        const outcome = catalog.run({ module: 'explore', params }, data.places, data.quality, store);
        if (outcome.status !== 'ok') throw new Error(outcome.message);
        const runs: ExecutedRun[] = [
            { runId: outcome.runId, module: 'explore', params: store.params(outcome.runId), source: 'llm' },
        ];
        return { store, runs };
    }

    it('grouped: headline, bar chart of byGroup, groups table, no empty places table; valid', () => {
        const { store, runs } = withExplore(milano(), { categories: ['Farmacia'], groupBy: 'postalCode' });
        const program = buildFallbackLayout(runs, store, catalog);
        expect(program).toContain('{{explore.metrics.matchedPlaces}}');
        expect(program).toMatch(/HorizontalBarChart\(raAggAData\.label, \[Series\("Places", raAggAData\.count\)\]\)/);
        expect(program).toContain('explore.groups');
        expect(program).not.toContain('explore.places');
        expect(program).not.toContain('PlaceMap');
        const result = validateLayout(program, store);
        expect(result.ok ? [] : result.errors).toEqual([]);
    });

    it('list: places table and its map, no empty groups table or chart; valid', () => {
        const { store, runs } = withExplore(newYork(), { groupBy: 'none', reviews: { atLeast: 1000 } });
        const program = buildFallbackLayout(runs, store, catalog);
        expect(program).toContain('explore.places');
        expect(program).toMatch(/PlaceMap\(raTableBData\)/);
        expect(program).not.toContain('explore.groups');
        expect(program).not.toContain('HorizontalBarChart');
        expect(program).not.toContain('explore.matches');
        const result = validateLayout(program, store);
        expect(result.ok ? [] : result.errors).toEqual([]);
    });

    it('keeps an empty table that is not declared emptyByDesign (leads)', () => {
        const { store, runs } = runAll(milano(), [{ params: { minReviews: 100000 } }]);
        expect(buildFallbackLayout(runs, store, catalog)).toContain('leads.all');
    });
});

describe('fallback layout in the report language (008 review)', () => {
    const allModules = (data: AcceptedResult) => {
        const store = createResultStore();
        const runs: ExecutedRun[] = MVP_MODULES.map((m) => {
            const outcome = catalog.run({ module: m.id, params: {} }, data.places, data.quality, store);
            if (outcome.status !== 'ok') throw new Error(outcome.message);
            return { runId: outcome.runId, module: m.id, params: store.params(outcome.runId), source: 'default' };
        });
        return { store, runs };
    };

    it('has Italian texts for every headline, aggregate, table and shown column of every module', async () => {
        const { FALLBACK_TEXTS } = await import('../../src/compose/layout/fallback-texts.js');
        for (const m of MVP_MODULES) {
            const it_ = FALLBACK_TEXTS.it.modules?.[m.id];
            expect(it_, m.id).toBeDefined();
            const d = catalog.declaration(m.id);
            for (const h of d.headline ?? []) expect(it_!.headline[h.metric], `${m.id} ${h.metric}`).toBeDefined();
            for (const a of d.aggregates) expect(it_!.aggregates[a], `${m.id} ${a}`).toBeDefined();
            for (const t of d.tables.filter((x) => !x.internal)) {
                expect(it_!.tables[t.name], `${m.id} ${t.name}`).toBeDefined();
                if (t.weekValue === undefined) {
                    for (const c of t.columns.slice(0, 8))
                        expect(it_!.columns[c.name], `${m.id} ${t.name}.${c.name}`).toBeDefined();
                }
            }
        }
    });

    it('builds a valid Italian layout without English module texts, and keeps English for English', () => {
        const { store, runs } = allModules(milano());
        const it_ = buildFallbackLayout(runs, store, catalog, 'it');
        expect(validateLayout(it_, store, catalog).ok).toBe(true);
        for (const english of [
            'Lead priorities',
            'Underserved zones',
            'Uncovered opening hours',
            '"Map"',
            '"Notes"',
            '"Places"',
        ])
            expect(it_).not.toContain(english);
        expect(it_).toContain('Orari scoperti');
        const en = buildFallbackLayout(runs, store, catalog, 'en');
        expect(validateLayout(en, store, catalog).ok).toBe(true);
        expect(en).toContain('Uncovered opening hours');
    });
});
