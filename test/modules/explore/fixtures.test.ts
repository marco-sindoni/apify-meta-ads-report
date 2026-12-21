import { describe, expect, it } from 'vitest';
import { ExploreResultSchema, type GroupRow, type PlaceRow } from '../../../src/modules/explore/schema.js';
import { milano, newYork } from '../helpers.js';
import { runWith } from './helpers.js';

describe('explore on the real fixtures (US1, US2, SC-002)', () => {
    it('New York: 1,000+ reviews and rating below 4.5 gives 10 places, most reviewed first', () => {
        const ny = newYork();
        const result = runWith(
            ny.places,
            { groupBy: 'none', reviews: { atLeast: 1000 }, rating: { below: 4.5 } },
            ny.quality.profile,
        );
        ExploreResultSchema.parse(result);
        const rows = result.tables.places as PlaceRow[];
        expect(rows).toHaveLength(10);
        expect(rows.every((r) => (r.reviewsCount ?? 0) >= 1000 && (r.rating ?? 5) < 4.5)).toBe(true);
        const reviews = rows.map((r) => r.reviewsCount ?? 0);
        expect(reviews).toEqual([...reviews].sort((a, b) => b - a));
        expect(result.metrics.matchedPlaces).toBe(10);
        expect(result.metrics.matchedShare).toBeCloseTo(10 / ny.places.length, 3);
        expect(result.tables.groups).toEqual([]);
        expect(result.tables.matches!.filter((m) => (m as { matched: boolean }).matched)).toHaveLength(10);
    });

    it('a filter set without match gives empty tables and a note, without error', () => {
        const ny = newYork();
        const result = runWith(ny.places, { groupBy: 'none', nameContains: 'zzzz-no-such-place' }, ny.quality.profile);
        expect(result.tables.places).toEqual([]);
        expect(result.notes.map((n) => n.code)).toContain('no-match');
    });

    it('Milano: pharmacies by postal code give 18 groups summing to 50', () => {
        const mi = milano();
        const result = runWith(mi.places, { categories: ['Farmacia'], groupBy: 'postalCode' }, mi.quality.profile);
        ExploreResultSchema.parse(result);
        const rows = result.tables.groups as GroupRow[];
        expect(rows).toHaveLength(18);
        expect(rows.reduce((n, r) => n + r.count, 0)).toBe(50);
        expect(rows[0]).toMatchObject({ label: '20124', count: 8, rank: 1 });
    });

    it('New York by category sums to every place; Milano by neighborhood is all Not given with a note', () => {
        const ny = newYork();
        const rows = runWith(ny.places, {}, ny.quality.profile).tables.groups as GroupRow[];
        expect(rows.reduce((n, r) => n + r.count, 0)).toBe(ny.places.length);
        const mi = milano();
        const hood = runWith(mi.places, { groupBy: 'neighborhood' }, mi.quality.profile);
        expect((hood.tables.groups as GroupRow[]).map((r) => r.code)).toEqual(['notGiven']);
        expect(hood.notes.map((n) => n.code)).toContain('group-field-sparse');
    });

    it('is deterministic', () => {
        const ny = newYork();
        const raw = { groupBy: 'postalCode', sortBy: 'avgRating' };
        expect(runWith(ny.places, raw, ny.quality.profile)).toEqual(runWith(ny.places, raw, ny.quality.profile));
    });
});
