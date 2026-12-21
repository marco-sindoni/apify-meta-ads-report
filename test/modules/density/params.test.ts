import { describe, expect, it } from 'vitest';
import { createCatalog, createResultStore } from '../../../src/modules/index.js';
import { runDensity } from '../../../src/modules/density/index.js';
import type { RankedZone, Zone } from '../../../src/modules/density/schema.js';
import { milano } from '../helpers.js';
import { ctx, densityParams, inCell, pharmacy, restaurant } from './helpers.js';

const mi = milano();
const catalog = createCatalog();

describe('density settings (US3)', () => {
    it('{} is valid with the defaults', () => {
        expect(densityParams()).toEqual({ categories: [], topK: 5 });
    });

    it('matches the primary or an additional category, case-insensitive', () => {
        const places = [
            ...inCell(0, 0, 3, pharmacy),
            ...inCell(0, 0, 3, { category: 'Drugstore', categories: ['Drugstore', 'FARMACIA'] }),
            ...inCell(2, 0, 6, restaurant),
        ];
        const result = runDensity(places, densityParams({ categories: ['farmacia'] }), ctx);
        expect(result.metrics.offerPlaces).toBe(6);
        expect(result.metrics.contextPlaces).toBe(6);
    });

    it('uses the requested zone side and reports it', () => {
        const result = runDensity(mi.places, densityParams({ cellSizeMeters: 1500 }), { profile: mi.quality.profile });
        expect(result.metrics.cellSizeMeters).toBe(1500);
        const z = (result.tables.zones as Zone[])[0]!;
        expect((z.north - z.south) * 111_320).toBeCloseTo(1500, -1);
    });

    it('refuses out-of-range and unknown settings through the catalog, with the allowed values', () => {
        for (const params of [{ cellSizeMeters: 50 }, { cellSizeMeters: 20_000 }, { topK: 0 }, { radius: 3 }]) {
            const outcome = catalog.run({ module: 'density', params }, mi.places, mi.quality, createResultStore());
            expect(outcome).toEqual(expect.objectContaining({ status: 'refused', code: 'invalid-params' }));
            expect(outcome.status === 'refused' && outcome.message).toContain('cellSizeMeters');
        }
    });

    it('gives no ranking and a note when no place has the categories', () => {
        const result = runDensity(mi.places, densityParams({ categories: ['Palestra'] }), {
            profile: mi.quality.profile,
        });
        expect(result.tables.ranking).toEqual([]);
        expect(result.notes.map((n) => n.code)).toContain('no-matching-category');
        expect(result.notes.map((n) => n.code)).not.toContain('relative-measure');
    });

    it('uses demand only without categories on a mixed dataset', () => {
        const result = runDensity(mi.places, densityParams(), { profile: mi.quality.profile });
        expect(result.metrics.offerPlaces).toBe(mi.places.length);
        expect(result.notes.map((n) => n.code)).toContain('no-context');
    });

    it('cuts the composer selection to topK', () => {
        const result = runDensity(mi.places, densityParams({ topK: 2 }), { profile: mi.quality.profile });
        expect(result.selection).toHaveLength(2);
        const ranking = result.tables.ranking as RankedZone[];
        expect(result.selection[0]).toEqual({
            rank: 1,
            ref: ranking[0]!.ref,
            label: { untrusted: ranking[0]!.label },
            score: ranking[0]!.score,
            reasons: ranking[0]!.reasons.map((r) => r.code),
            offer: ranking[0]!.offer,
            context: ranking[0]!.context,
            reviewsPerPlace: ranking[0]!.reviewsPerPlace,
        });
    });
});
