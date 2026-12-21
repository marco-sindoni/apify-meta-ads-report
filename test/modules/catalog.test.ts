import { describe, expect, it } from 'vitest';
import {
    createCatalog,
    createResultStore,
    CATALOG_TOKEN_CAP,
    estimateTokens,
    leadsModule,
} from '../../src/modules/index.js';
import { milano, newYork, qualityFor } from './helpers.js';

const mi = milano();
const catalog = createCatalog();
const emptyResult = {
    tables: { all: [] },
    selection: [],
    aggregates: { byGap: [], byCategory: [] },
    metrics: {},
    notes: [],
};

describe('catalog description (FR-002, FR-004, FR-005)', () => {
    const description = catalog.describe(mi.quality);
    const json = JSON.stringify(description);

    it('lists leads as available with params, tables, aggregates and metrics', () => {
        expect(description.modules.map((m) => m.id)).toEqual(['leads', 'density', 'hours', 'explore']);
        const leads = description.modules[0];
        expect(leads?.available).toBe(true);
        expect(leads?.reason).toBeUndefined();
        expect(leads?.params.topK).toEqual(expect.objectContaining({ type: 'integer', min: 1, max: 25, default: 10 }));
        expect(leads?.params.gaps).toEqual(
            expect.objectContaining({
                type: 'string[]',
                enum: ['noWebsite', 'unclaimed', 'noPhone', 'noHours', 'lowRating'],
            }),
        );
        expect(leads?.params.minReviews).toEqual(expect.objectContaining({ min: 0, max: 100_000, default: 0 }));
        expect(leads?.params.categories).toEqual(expect.objectContaining({ type: 'string[]', default: [] }));
        expect(leads?.tables).toEqual([{ key: 'leads.all', columns: expect.arrayContaining(['rank', 'score']) }]);
        expect(leads?.aggregates).toEqual(['leads.byGap', 'leads.byCategory']);
        expect(Object.keys(leads?.metrics ?? {})).toContain('withoutWebsiteShare');
    });

    it('carries the dataset profile', () => {
        expect(description.dataset.placeCount).toBe(100);
        expect(description.dataset.language).toBe(mi.quality.profile.language);
        expect(description.dataset.coverage.website).toBe(0.9);
    });

    it('contains no place name or category (no scraped text)', () => {
        for (const p of mi.places) {
            expect(json).not.toContain(p.name);
            for (const c of [p.category, ...p.categories]) expect(json).not.toContain(`"${c}"`);
        }
    });

    it(`stays under ${CATALOG_TOKEN_CAP} estimated tokens`, () => {
        expect(estimateTokens(description)).toBeLessThanOrEqual(CATALOG_TOKEN_CAP);
    });

    it('describes explore compactly: tables groups and places, not matches; entry under 900 tokens (spec 009)', () => {
        const explore = description.modules.find((m) => m.id === 'explore')!;
        expect(explore.available).toBe(true);
        expect(explore.tables.map((t) => t.key)).toEqual(['explore.groups', 'explore.places']);
        expect(explore.aggregates).toEqual(['explore.byGroup']);
        expect(Object.keys(explore.params)).toContain('groupBy');
        expect(estimateTokens(explore)).toBeLessThanOrEqual(900);
        expect(estimateTokens(catalog.describe(newYork().quality))).toBeLessThanOrEqual(CATALOG_TOKEN_CAP);
    });
});

describe('requests (FR-003, FR-006, SC-006)', () => {
    it('refuses an unknown module, naming the modules in the catalog', () => {
        const refusal = catalog.check({ module: 'quality' }, mi.quality, createResultStore());
        expect(refusal).toEqual(expect.objectContaining({ code: 'unknown-module' }));
        expect(refusal?.message).toMatch(/leads/);
    });

    it('refuses a module that spec 001 marked unavailable, with its reason', () => {
        const reason = 'Review counts are available for 10% of places (1 of 10); at least 60% is required.';
        const quality = qualityFor(mi.quality.profile, false, reason);
        expect(catalog.describe(quality).modules[0]).toEqual(expect.objectContaining({ available: false, reason }));
        const outcome = catalog.run({ module: 'leads' }, mi.places, quality, createResultStore());
        expect(outcome).toEqual({
            status: 'refused',
            code: 'module-unavailable',
            message: expect.stringContaining(reason),
        });
    });

    it('refuses invalid params saying what is allowed, without running', () => {
        const store = createResultStore();
        const tooBig = catalog.run({ module: 'leads', params: { topK: 30 } }, mi.places, mi.quality, store);
        expect(tooBig).toEqual(expect.objectContaining({ code: 'invalid-params' }));
        expect(tooBig.status === 'refused' && tooBig.message).toMatch(/topK.*1-25/);
        const unknown = catalog.run({ module: 'leads', params: { foo: 1 } }, mi.places, mi.quality, store);
        expect(unknown.status === 'refused' && unknown.message).toMatch(/foo/);
        const badGap = catalog.run({ module: 'leads', params: { gaps: ['noEmail'] } }, mi.places, mi.quality, store);
        expect(badGap).toEqual(expect.objectContaining({ code: 'invalid-params' }));
        expect(store.keys()).toEqual([]);
    });

    it('refuses a repeated or invalid run name', () => {
        const store = createResultStore();
        expect(catalog.run({ module: 'leads' }, mi.places, mi.quality, store)).toEqual({
            status: 'ok',
            runId: 'leads',
        });
        expect(catalog.run({ module: 'leads' }, mi.places, mi.quality, store)).toEqual(
            expect.objectContaining({ code: 'duplicate-run-id' }),
        );
        expect(catalog.run({ module: 'leads', as: 'Bad-name' }, mi.places, mi.quality, store)).toEqual(
            expect.objectContaining({ code: 'invalid-run-id' }),
        );
    });
});

describe('results and keys (FR-007, FR-008, FR-009)', () => {
    const store = createResultStore();
    catalog.run({ module: 'leads' }, mi.places, mi.quality, store);
    const second = catalog.run(
        { module: 'leads', as: 'leadsNoWebsite', params: { gaps: ['noWebsite'] } },
        mi.places,
        mi.quality,
        store,
    );

    it('runs the same module twice under distinct names', () => {
        expect(second).toEqual({ status: 'ok', runId: 'leadsNoWebsite' });
        expect(store.runIds()).toEqual(['leads', 'leadsNoWebsite']);
        expect((store.get('leads.all') as unknown[]).length).toBe(40);
        expect((store.get('leadsNoWebsite.all') as unknown[]).length).toBe(10);
    });

    it('answers whether a key exists', () => {
        for (const key of [
            'leads.all',
            'leads.byGap',
            'leads.byCategory',
            'leads.metrics',
            'leads.metrics.leadCount',
            'leads.notes',
        ]) {
            expect(store.has(key), key).toBe(true);
        }
        expect(store.has('leadz.all')).toBe(false);
        expect(store.has('leads.metrics.nope')).toBe(false);
        expect(store.get('leads.metrics.leadCount')).toBe(40);
    });

    it('check does not run anything', () => {
        const fresh = createResultStore();
        expect(catalog.check({ module: 'leads' }, mi.quality, fresh)).toBeUndefined();
        expect(fresh.keys()).toEqual([]);
    });

    it('throws when a module breaks its declared result schema', () => {
        const broken = createCatalog([{ ...leadsModule, run: () => ({ ...emptyResult, metrics: {} }) }]);
        expect(() => broken.run({ module: 'leads' }, mi.places, mi.quality, createResultStore())).toThrow();
    });
});

describe('table declarations for the run output (spec 006)', () => {
    it('leads.all declares summary columns, place key and place columns', () => {
        const table = leadsModule.tables.find((t) => t.name === 'all');
        expect(table?.summaryColumns).toEqual([
            'rank',
            'name',
            'category',
            'score',
            'gaps',
            'contact',
            'rating',
            'reviewsCount',
        ]);
        expect(table?.placeKey).toBe('id');
        expect(table?.placeColumns).toEqual(['rank', 'score', 'gaps', 'possibleChain']);
    });

    it('refuses undeclared summary, key or place columns at registration', () => {
        const withTable = (extra: Record<string, unknown>) => ({
            ...leadsModule,
            tables: [{ ...leadsModule.tables[0]!, ...extra }],
        });
        expect(() => createCatalog([withTable({ summaryColumns: ['rank', 'nope'] })])).toThrow(/nope/);
        expect(() => createCatalog([withTable({ placeKey: 'placeId' })])).toThrow(/placeId/);
        expect(() => createCatalog([withTable({ placeKey: undefined, placeColumns: ['rank'] })])).toThrow(/placeKey/);
        expect(() => createCatalog([leadsModule])).not.toThrow();
    });
});

describe('zone and internal tables (spec 007)', () => {
    const bounds = ['south', 'west', 'north', 'east'].map((name) => ({
        name,
        description: name,
        format: 'coordinate' as const,
    }));
    const base = leadsModule.tables[0]!;
    const withTable = (extra: Record<string, unknown>) => ({ ...leadsModule, tables: [{ ...base, ...extra }] });

    it('accepts a numeric zoneValue on a table with the four bounds columns', () => {
        expect(() =>
            createCatalog([withTable({ columns: [...base.columns, ...bounds], zoneValue: 'score' })]),
        ).not.toThrow();
    });

    it('refuses a zoneValue that is not a numeric declared column, or without bounds', () => {
        expect(() => createCatalog([withTable({ columns: [...base.columns, ...bounds], zoneValue: 'name' })])).toThrow(
            /numeric/,
        );
        expect(() => createCatalog([withTable({ columns: [...base.columns, ...bounds], zoneValue: 'nope' })])).toThrow(
            /numeric/,
        );
        expect(() => createCatalog([withTable({ zoneValue: 'score' })])).toThrow(/south, west, north, east/);
    });

    it('accepts a numeric weekValue on a table with day and hour, refuses it otherwise (spec 008)', () => {
        const week = [
            { name: 'day', description: 'Day', format: 'weekday' as const },
            { name: 'hour', description: 'Hour', format: 'hour' as const },
        ];
        expect(() =>
            createCatalog([withTable({ columns: [...base.columns, ...week], weekValue: 'score' })]),
        ).not.toThrow();
        expect(() => createCatalog([withTable({ columns: [...base.columns, ...week], weekValue: 'name' })])).toThrow(
            /weekValue must be a numeric/,
        );
        expect(() => createCatalog([withTable({ weekValue: 'score' })])).toThrow(/weekValue needs columns day, hour/);
    });

    it('leaves internal tables out of the composer description and of the layout keys', async () => {
        const { availableFields } = await import('../../src/compose/layout/fields.js');
        const internal = createCatalog([withTable({ internal: true })]);
        expect(internal.describe(mi.quality).modules[0]?.tables).toEqual([]);
        const store = createResultStore();
        internal.run({ module: 'leads' }, mi.places, mi.quality, store);
        expect(store.has('leads.all')).toBe(true);
        expect(availableFields('leads.all', store, internal)).toBeUndefined();
        expect(availableFields('leads.metrics', store, internal)).toBeDefined();
    });
});

describe('density in the catalog (spec 007, contracts/density.md)', () => {
    it('is available with coordinates and described without rows or scraped text', () => {
        const description = catalog.describe(mi.quality);
        const density = description.modules.find((m) => m.id === 'density');
        expect(density?.available).toBe(true);
        expect(Object.keys(density?.params ?? {})).toEqual(['categories', 'cellSizeMeters', 'topK']);
        expect(density?.params.cellSizeMeters).toEqual(expect.objectContaining({ min: 200, max: 10_000 }));
        expect(density?.tables.map((t) => t.key)).toEqual(['density.ranking', 'density.zones', 'density.gaps']);
        expect(density?.aggregates).toEqual(['density.byZone']);
        expect(Object.keys(density?.metrics ?? {})).toContain('underservedZones');
        const json = JSON.stringify(density);
        for (const p of mi.places) if (p.postalCode) expect(json).not.toContain(p.postalCode);
    });

    it('is unavailable with the 001 reason when coordinates are missing', () => {
        const reason = 'Coordinates are available for 50% of places; at least 90% is required.';
        const quality = { ...mi.quality, modules: { ...mi.quality.modules, density: { available: false, reason } } };
        expect(catalog.describe(quality).modules.find((m) => m.id === 'density')).toEqual(
            expect.objectContaining({ available: false, reason }),
        );
        expect(catalog.run({ module: 'density' }, mi.places, quality, createResultStore())).toEqual(
            expect.objectContaining({ code: 'module-unavailable' }),
        );
    });

    it('gives one structured-output entry for shared settings (categories, topK)', async () => {
        const { paramsJsonSchema } = await import('../../src/compose/select/schema.js');
        const schema = paramsJsonSchema(
            createCatalog()
                .moduleIds()
                .map((id) => catalog.declaration(id).paramsSchema),
        );
        const props = schema.properties as Record<string, Record<string, unknown>>;
        expect(props.categories).not.toHaveProperty('anyOf');
        expect(props.topK).not.toHaveProperty('anyOf');
        // Bounds are checked by the catalog, not sent in the schema (spec 011 latency probe).
        expect(props.cellSizeMeters).toEqual(expect.objectContaining({ type: 'integer' }));
        expect(props.cellSizeMeters).not.toHaveProperty('minimum');
    });
});

describe('hours in the catalog (spec 008, contracts/hours.md)', () => {
    it('is available with readable hours and described without rows or scraped text', () => {
        const hours = catalog.describe(mi.quality).modules.find((m) => m.id === 'hours');
        expect(hours?.available).toBe(true);
        expect(Object.keys(hours?.params ?? {})).toEqual(['categories', 'days', 'fromHour', 'toHour', 'topK']);
        expect(hours?.tables.map((t) => t.key)).toEqual(['hours.bands', 'hours.week', 'hours.coverers']);
        expect(hours?.aggregates).toEqual(['hours.byDay']);
        expect(Object.keys(hours?.metrics ?? {})).toContain('topBand');
    });

    it('is unavailable with the reason of spec 001 when hours are not readable', () => {
        const reason = 'Readable opening hours are available for 20% of places (20 of 100); at least 50% is required.';
        const quality = { ...mi.quality, modules: { ...mi.quality.modules, hours: { available: false, reason } } };
        const hours = catalog.describe(quality).modules.find((m) => m.id === 'hours');
        expect(hours?.available).toBe(false);
        expect(hours?.reason).toBe(reason);
    });

    it('keeps the whole description of three modules under the cap', () => {
        expect(estimateTokens(catalog.describe(mi.quality))).toBeLessThanOrEqual(CATALOG_TOKEN_CAP);
    });
});
