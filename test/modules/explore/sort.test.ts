import { describe, expect, it } from 'vitest';
import type { PlaceRow } from '../../../src/modules/explore/schema.js';
import { makePlace } from '../helpers.js';
import { runWith } from './helpers.js';

const names = (rows: { name: string }[]) => rows.map((r) => r.name);

describe('list sorting (US2, FR-009, research R4)', () => {
    const places = [
        makePlace({ id: 'p1', name: 'Bravo', rating: 4.1, reviewsCount: 100 }),
        makePlace({ id: 'p2', name: 'Alpha', rating: null, reviewsCount: 100 }),
        makePlace({ id: 'p3', name: 'Charlie', rating: 4.8, reviewsCount: null }),
        makePlace({ id: 'p4', name: 'Delta', rating: 4.1, reviewsCount: 300 }),
    ];
    const list = (raw: Record<string, unknown>) =>
        runWith(places, { groupBy: 'none', ...raw }).tables.places as PlaceRow[];

    it('defaults to reviews descending, nulls last, ties by name', () => {
        expect(names(list({}))).toEqual(['Delta', 'Alpha', 'Bravo', 'Charlie']);
    });

    it('rating both ways keeps nulls last; ties by reviews then name', () => {
        expect(names(list({ sortBy: 'rating' }))).toEqual(['Charlie', 'Delta', 'Bravo', 'Alpha']);
        expect(names(list({ sortBy: 'rating', order: 'asc' }))).toEqual(['Delta', 'Bravo', 'Charlie', 'Alpha']);
    });

    it('name ascending and descending; ranks follow the order', () => {
        expect(names(list({ sortBy: 'name', order: 'asc' }))).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta']);
        const rows = list({ sortBy: 'name' });
        expect(names(rows)).toEqual(['Delta', 'Charlie', 'Bravo', 'Alpha']);
        expect(rows.map((r) => r.rank)).toEqual([1, 2, 3, 4]);
    });
});
