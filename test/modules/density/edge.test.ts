import { describe, expect, it } from 'vitest';
import { createCatalog, createResultStore } from '../../../src/modules/index.js';
import { runDensity } from '../../../src/modules/density/index.js';
import { DensityResultSchema, type Zone } from '../../../src/modules/density/schema.js';
import { makePlace, milano } from '../helpers.js';
import { ctx, densityParams, inCell } from './helpers.js';

describe('density edge cases (US4)', () => {
    it('counts places without reviews in the offer, not in the demand', () => {
        const places = [...inCell(0, 0, 3, { reviewsCount: null }), ...inCell(0, 0, 1, { reviewsCount: 90 })];
        const result = runDensity(places, densityParams(), ctx);
        const zone = (result.tables.zones as Zone[])[0]!;
        expect(zone.offer).toBe(4);
        expect(zone.reviews).toBe(90);
        expect(zone.reviewsPerPlace).toBe(22.5);
    });

    it('runs twice in one report under different names', () => {
        const mi = milano();
        const catalog = createCatalog();
        const store = createResultStore();
        expect(catalog.run({ module: 'density' }, mi.places, mi.quality, store).status).toBe('ok');
        expect(
            catalog.run(
                { module: 'density', params: { categories: ['Farmacia'] }, as: 'density2' },
                mi.places,
                mi.quality,
                store,
            ).status,
        ).toBe('ok');
        expect(store.has('density.ranking') && store.has('density2.ranking')).toBe(true);
    });

    it('does not fail far north or with an empty list', () => {
        const north = Array.from({ length: 12 }, (_, i) =>
            makePlace({ location: { lat: 78.2 + i * 0.001, lng: 15.6 + i * 0.002 } }),
        );
        expect(() => DensityResultSchema.parse(runDensity(north, densityParams(), ctx))).not.toThrow();
        const empty = runDensity([], densityParams(), ctx);
        expect(() => DensityResultSchema.parse(empty)).not.toThrow();
        expect(empty.notes.map((n) => n.code)).toContain('too-few-zones');
    });
});
