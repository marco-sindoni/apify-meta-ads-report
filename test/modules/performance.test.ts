import { describe, expect, it } from 'vitest';
import { estimateTokens } from '../../src/modules/tokens.js';
import { COMPOSER_TOKEN_CAP } from '../../src/modules/leads/config.js';
import { createCatalog, createResultStore } from '../../src/modules/index.js';
import { runDensity } from '../../src/modules/density/index.js';
import { DensityParamsSchema } from '../../src/modules/density/params.js';
import { runLeads } from '../../src/modules/leads/index.js';
import { runHours } from '../../src/modules/hours/index.js';
import { HoursParamsSchema } from '../../src/modules/hours/params.js';
import { milano, newYork, params } from './helpers.js';

/** 1,000 places from the real fixtures, with unique ids and names. */
function thousandPlaces() {
    const mi = milano();
    const base = [...mi.places, ...newYork().places];
    const places = Array.from({ length: 1000 }, (_, i) => {
        const p = base[i % base.length] as (typeof base)[number];
        return { ...p, id: `${p.id}-${i}`, name: `${p.name} ${i}` };
    });
    return { places, quality: { ...mi.quality, profile: { ...mi.quality.profile, placeCount: 1000 } } };
}

describe('size and speed (SC-004, SC-005)', () => {
    const { places, quality } = thousandPlaces();

    it('ranks 1,000 places in under 1 second', () => {
        const start = performance.now();
        const result = runLeads(places, params(), { profile: quality.profile });
        expect(performance.now() - start).toBeLessThan(1000);
        expect(result.metrics.placesAnalyzed).toBe(1000);
    });

    it(`keeps the composer package under ${COMPOSER_TOKEN_CAP} tokens with topK 25, without tables`, () => {
        const store = createResultStore();
        createCatalog().run({ module: 'leads', params: { topK: 25 } }, places, quality, store);
        const pkg = store.composerPackage('leads');
        expect(pkg.selection).toHaveLength(25);
        expect(pkg).not.toHaveProperty('tables');
        expect(estimateTokens(pkg)).toBeLessThanOrEqual(COMPOSER_TOKEN_CAP);
    });
});

describe('density size and speed (spec 007, SC-004)', () => {
    const { places, quality } = thousandPlaces();
    const twoThousand = [...places, ...places.map((p) => ({ ...p, id: `${p.id}-b` }))];

    it('analyzes 2,000 places in under 1 second', () => {
        const start = performance.now();
        const result = runDensity(twoThousand, DensityParamsSchema.parse({}), { profile: quality.profile });
        expect(performance.now() - start).toBeLessThan(1000);
        expect(result.metrics.placesAnalyzed).toBe(2000);
    });

    it(`keeps the density composer package under ${COMPOSER_TOKEN_CAP} tokens with topK 25`, () => {
        const store = createResultStore();
        createCatalog().run({ module: 'density', params: { topK: 25 } }, places, quality, store);
        const pkg = store.composerPackage('density');
        expect(pkg).not.toHaveProperty('tables');
        expect(estimateTokens(pkg)).toBeLessThanOrEqual(COMPOSER_TOKEN_CAP);
    });
});

describe('hours size and speed (spec 008, SC-004)', () => {
    const { places, quality } = thousandPlaces();
    const twoThousand = [...places, ...places.map((p) => ({ ...p, id: `${p.id}-b` }))];

    it('analyzes 2,000 places in under 1 second', () => {
        const start = performance.now();
        const result = runHours(twoThousand, HoursParamsSchema.parse({ categories: ['Farmacia'] }));
        expect(performance.now() - start).toBeLessThan(1000);
        expect(result.metrics.placesAnalyzed).toBe(2000);
    });

    it(`keeps the hours composer package under ${COMPOSER_TOKEN_CAP} tokens with topK 25`, () => {
        const store = createResultStore();
        createCatalog().run({ module: 'hours', params: { topK: 25 } }, places, quality, store);
        const pkg = store.composerPackage('hours');
        expect(pkg).not.toHaveProperty('tables');
        expect(estimateTokens(pkg)).toBeLessThanOrEqual(COMPOSER_TOKEN_CAP);
    });
});
