import { describe, expect, it } from 'vitest';
import { EXPLORE } from '../../../src/modules/explore/config.js';
import { fullProfile, makePlace } from '../helpers.js';
import { runWith } from './helpers.js';

describe('explore notes (US4, FR-012, FR-013)', () => {
    it('lists the notes in a fixed order with their values', () => {
        const places = [
            makePlace({ category: 'A', rating: null }),
            makePlace({ category: 'A', unclaimed: null, postalCode: null }),
            makePlace({ category: 'B', postalCode: '1' }),
        ];
        const result = runWith(
            places,
            { rating: { atLeast: 1 }, has: ['claimed', 'website'], groupBy: 'postalCode' },
            fullProfile({ website: 0 }),
            { truncatedByLimit: 5, searchLimitReached: false },
        );
        expect(result.notes.map((n) => [n.code, n.values])).toEqual([
            ['missing-values', { count: 1, field: 'field.rating' }],
            ['missing-values', { count: 1, field: 'field.claimed' }],
            ['field-not-collected', { field: 'field.website' }],
            ['few-places', { groups: 1, fewPlaces: EXPLORE.FEW_PLACES }],
            ['collection-incomplete', undefined],
        ]);
    });

    it('no match, sparse grouping field, groups merged', () => {
        expect(runWith([makePlace()], { nameContains: 'zz' }).notes[0]?.code).toBe('no-match');
        const sparse = runWith([makePlace(), makePlace({ postalCode: '1' })], { groupBy: 'postalCode' });
        expect(sparse.notes.find((n) => n.code === 'group-field-sparse')?.values).toEqual({
            count: 1,
            coverage: 50,
            field: 'field.postalCode',
        });
        const many = Array.from({ length: EXPLORE.MAX_GROUPS + 2 }, (_, i) => [
            makePlace({ postalCode: `P${i}` }),
            makePlace({ postalCode: `P${i}` }),
            makePlace({ postalCode: `P${i}` }),
        ]).flat();
        expect(runWith(many, { groupBy: 'postalCode' }).notes.find((n) => n.code === 'groups-merged')?.values).toEqual({
            groups: 2,
            maxGroups: EXPLORE.MAX_GROUPS,
        });
    });

    it('notes the incomplete collection when the scraper limit was reached', () => {
        const result = runWith([makePlace()], {}, fullProfile(), { truncatedByLimit: 0, searchLimitReached: true });
        expect(result.notes.map((n) => n.code)).toContain('collection-incomplete');
    });
});
