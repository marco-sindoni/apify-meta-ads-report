import { describe, expect, it } from 'vitest';
import {
    CATALOG_TOKEN_CAP,
    createCatalog,
    createResultStore,
    estimateTokens,
    MVP_MODULES,
} from '../../src/modules/index.js';
import { curious, official } from './helpers.js';

const data = curious();
const catalog = createCatalog();
const longevity = MVP_MODULES.find((m) => m.id === 'longevity')!;

describe('catalog description', () => {
    const description = catalog.describe(data.quality);
    const json = JSON.stringify(description);

    it('lists the six modules with settings, tables, aggregates and metrics', () => {
        expect(description.modules.map((m) => m.id)).toEqual([
            'advertisers',
            'longevity',
            'calendar',
            'messaging',
            'audience',
            'explore',
        ]);
        expect(description.modules.every((m) => m.available)).toBe(true);
        const entry = description.modules[1]!;
        expect(entry.params.topK).toEqual(expect.objectContaining({ type: 'integer', min: 1, max: 25, default: 10 }));
        expect(entry.params.advertisers).toEqual(expect.objectContaining({ type: 'string[]', default: [] }));
        expect(entry.tables.map((t) => t.key)).toEqual(['longevity.ads', 'longevity.byAdvertiser']);
        expect(Object.keys(entry.metrics)).toContain('activeAds');
    });

    it('leaves internal tables out', () => {
        const explore = description.modules.find((m) => m.id === 'explore')!;
        expect(explore.tables.map((t) => t.key)).toEqual(['explore.groups', 'explore.ads']);
    });

    it('contains no scraped text', () => {
        for (const a of data.ads) {
            expect(json).not.toContain(a.advertiserName);
            if (a.text) expect(json).not.toContain(a.text.slice(0, 40));
        }
    });

    it(`stays under ${CATALOG_TOKEN_CAP} estimated tokens`, () => {
        expect(estimateTokens(description)).toBeLessThanOrEqual(CATALOG_TOKEN_CAP);
        expect(estimateTokens(catalog.describe(official().quality))).toBeLessThanOrEqual(CATALOG_TOKEN_CAP);
    });

    it('gives the reason of an unavailable module', () => {
        const audience = catalog.describe(official().quality).modules.find((m) => m.id === 'audience')!;
        expect(audience.available).toBe(false);
        expect(audience.reason).toContain('EU/UK reach data');
    });
});

describe('requests', () => {
    const run = (request: { module: string; params?: object; as?: string }, store = createResultStore()) =>
        catalog.run(request, data.ads, data.quality, store);

    it('refuses an unknown module, naming the modules in the catalog', () => {
        expect(run({ module: 'leads' })).toEqual({
            status: 'refused',
            code: 'unknown-module',
            message: expect.stringContaining('advertisers, longevity'),
        });
    });

    it('refuses an unavailable module with its reason', () => {
        const other = official();
        expect(catalog.run({ module: 'audience' }, other.ads, other.quality, createResultStore())).toEqual({
            status: 'refused',
            code: 'module-unavailable',
            message: expect.stringContaining('EU/UK reach data'),
        });
    });

    it('refuses invalid settings saying what is allowed, without running', () => {
        const store = createResultStore();
        const tooBig = run({ module: 'longevity', params: { topK: 30 } }, store);
        expect(tooBig).toEqual(expect.objectContaining({ code: 'invalid-params' }));
        expect(tooBig.status === 'refused' && tooBig.message).toMatch(/topK.*1-25/);
        const unknown = run({ module: 'longevity', params: { foo: 1 } }, store);
        expect(unknown.status === 'refused' && unknown.message).toMatch(/foo/);
        expect(run({ module: 'messaging', params: { offer: 'cashback' } }, store)).toEqual(
            expect.objectContaining({ code: 'invalid-params' }),
        );
        expect(store.keys()).toEqual([]);
    });

    it('runs the same module twice under distinct names only', () => {
        const store = createResultStore();
        expect(run({ module: 'longevity' }, store)).toEqual({ status: 'ok', runId: 'longevity' });
        expect(run({ module: 'longevity' }, store)).toEqual(expect.objectContaining({ code: 'duplicate-run-id' }));
        expect(run({ module: 'longevity', as: 'Bad-name' }, store)).toEqual(
            expect.objectContaining({ code: 'invalid-run-id' }),
        );
        expect(run({ module: 'longevity', as: 'gymsharkAds', params: { advertisers: ['gymshark'] } }, store)).toEqual({
            status: 'ok',
            runId: 'gymsharkAds',
        });
        expect(store.runIds()).toEqual(['longevity', 'gymsharkAds']);
        const names = (store.get('gymsharkAds.ads') as { advertiser: string }[]).map((r) => r.advertiser);
        expect(new Set(names)).toEqual(new Set(['Gymshark']));
    });

    it('check does not run anything', () => {
        const fresh = createResultStore();
        expect(catalog.check({ module: 'longevity' }, data.quality, fresh)).toBeUndefined();
        expect(fresh.keys()).toEqual([]);
    });

    it('throws when a module breaks its declared result schema', () => {
        const broken = createCatalog([
            { ...longevity, run: () => ({ tables: {}, selection: [], aggregates: {}, metrics: {}, notes: [] }) },
        ]);
        expect(() =>
            broken.run({ module: 'longevity' }, data.ads, data.quality, createResultStore()),
        ).toThrow();
    });
});

describe('table declarations', () => {
    it('refuses undeclared summary, key, ad or chart columns at registration', () => {
        const withTable = (extra: object) => ({ ...longevity, tables: [{ ...longevity.tables[0]!, ...extra }] });
        expect(() => createCatalog([withTable({ summaryColumns: ['rank', 'nope'] })])).toThrow(/nope/);
        expect(() => createCatalog([withTable({ adKey: 'adId' })])).toThrow(/adId/);
        expect(() => createCatalog([withTable({ chart: { label: 'x', values: ['rank'] } })])).toThrow(/x/);
        expect(() => createCatalog([withTable({ adKey: undefined, adColumns: ['rank'] })])).toThrow(/adKey/);
        expect(() => createCatalog([longevity])).not.toThrow();
    });
});
