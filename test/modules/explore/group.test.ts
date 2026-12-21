import { describe, expect, it } from 'vitest';
import type { Place } from '../../../src/data/types.js';
import { EXPLORE } from '../../../src/modules/explore/config.js';
import type { GroupRow } from '../../../src/modules/explore/schema.js';
import { fullProfile, makePlace } from '../helpers.js';
import { runWith } from './helpers.js';

const groups = (places: readonly Place[], raw: Record<string, unknown> = {}, profile = fullProfile()) =>
    runWith(places, raw, profile).tables.groups as GroupRow[];
const labels = (rows: GroupRow[]) => rows.map((r) => r.label);

describe('group keys and labels (US1, FR-004, research R3)', () => {
    it('primary category keyed by normalized value, most frequent spelling as label', () => {
        const rows = groups([
            makePlace({ category: 'Pizza restaurant' }),
            makePlace({ category: 'pizza  restaurant' }),
            makePlace({ category: 'Pizza restaurant' }),
            makePlace({ category: 'Bar' }),
        ]);
        expect(rows.map((r) => [r.key, r.code, r.label, r.count])).toEqual([
            ['v:pizza restaurant', null, 'Pizza restaurant', 3],
            ['v:bar', null, 'Bar', 1],
        ]);
    });

    it('rating bands at the configured edges, missing rating in Not given', () => {
        const rows = groups(
            [2.9, 3, 3.9, 4, 4.4, 4.5, 5, null].map((rating) => makePlace({ rating })),
            { groupBy: 'ratingBand', sortBy: 'name', order: 'asc' },
        );
        const byCode = Object.fromEntries(rows.map((r) => [r.code, r.count]));
        expect(byCode).toEqual({ ratingBelow3: 1, rating3: 2, rating4: 2, rating45: 2, notGiven: 1 });
        expect(rows.at(-1)).toMatchObject({ code: 'notGiven', rank: null, label: 'Not given' });
    });

    it('review bands, yes/no groups and an uncollected field all in Not given', () => {
        const places = [0, 1, 9, 10, 99, 100, 999, 1000].map((reviewsCount) => makePlace({ reviewsCount }));
        const byCode = Object.fromEntries(groups(places, { groupBy: 'reviewsBand' }).map((r) => [r.code, r.count]));
        expect(byCode).toEqual({ reviews0: 1, reviews1: 2, reviews10: 2, reviews100: 2, reviews1000: 1 });
        const web = groups([makePlace({ website: null }), makePlace(), makePlace()], { groupBy: 'website' });
        expect(web.map((r) => [r.code, r.label, r.count])).toEqual([
            ['yes', 'Yes', 2],
            ['no', 'No', 1],
        ]);
        const none = groups([makePlace({ website: null })], { groupBy: 'website' }, fullProfile({ website: 0 }));
        expect(none.map((r) => r.code)).toEqual(['notGiven']);
    });
});

describe('group indicators (US1, FR-005)', () => {
    it('count, share, averages and shares on known values; null without values; few places', () => {
        const places = [
            makePlace({ category: 'A', rating: 4, reviewsCount: 10, website: null, unclaimed: true }),
            makePlace({ category: 'A', rating: 5, reviewsCount: 30, unclaimed: null }),
            makePlace({ category: 'A', rating: null, reviewsCount: null, unclaimed: false }),
            makePlace({ category: 'B', rating: null, reviewsCount: null }),
        ];
        const [a, b] = groups(places);
        expect(a).toMatchObject({
            label: 'A',
            count: 3,
            share: 0.75,
            avgRating: 4.5,
            totalReviews: 40,
            medianReviews: 20,
            websiteShare: 0.667,
            claimedShare: 0.5,
            fewPlaces: false,
        });
        expect(b).toMatchObject({
            label: 'B',
            count: 1,
            avgRating: null,
            medianReviews: null,
            totalReviews: 0,
            fewPlaces: true,
        });
    });
});

describe('minimum size, others, order (US1, FR-006–FR-009)', () => {
    it('drops groups under minGroupSize and counts them', () => {
        const places = [...Array(3)].map(() => makePlace({ category: 'A' })).concat(makePlace({ category: 'B' }));
        const result = runWith(places, { minGroupSize: 2 });
        expect(labels(result.tables.groups as GroupRow[])).toEqual(['A']);
        expect(result.notes.find((n) => n.code === 'small-groups-excluded')?.values).toEqual({
            groups: 1,
            places: 1,
            minGroupSize: 2,
        });
    });

    it('merges groups beyond MAX_GROUPS into Others with recomputed indicators, after Not given', () => {
        const places: Place[] = [];
        for (let i = 0; i < EXPLORE.MAX_GROUPS + 3; i++) {
            const n = EXPLORE.MAX_GROUPS + 3 - i; // distinct sizes: the last three groups are the smallest
            for (let k = 0; k < n; k++)
                places.push(makePlace({ postalCode: `P${String(i).padStart(2, '0')}`, reviewsCount: 1 }));
        }
        places.push(makePlace({ postalCode: null }));
        const rows = groups(places, { groupBy: 'postalCode' });
        expect(rows).toHaveLength(EXPLORE.MAX_GROUPS + 2);
        expect(rows.at(-2)).toMatchObject({ code: 'notGiven', count: 1, rank: null });
        expect(rows.at(-1)).toMatchObject({ code: 'others', count: 3 + 2 + 1, totalReviews: 6, rank: null });
        expect(rows.slice(0, EXPLORE.MAX_GROUPS).map((r) => r.rank)).toEqual(
            Array.from({ length: EXPLORE.MAX_GROUPS }, (_, i) => i + 1),
        );
        expect(rows.reduce((n, r) => n + r.count, 0)).toBe(places.length);
    });

    it('sorts by every indicator, nulls last, ties by count, total reviews, label', () => {
        const places = [
            makePlace({ category: 'A', rating: 4.9, reviewsCount: 10 }),
            makePlace({ category: 'B', rating: 3.0, reviewsCount: 500 }),
            makePlace({ category: 'B', rating: 4.0, reviewsCount: 500 }),
            makePlace({ category: 'C', rating: null, reviewsCount: 20 }),
            makePlace({ category: 'D', rating: 4.9, reviewsCount: 10 }),
        ];
        expect(labels(groups(places))).toEqual(['B', 'C', 'A', 'D']);
        expect(labels(groups(places, { sortBy: 'avgRating' }))).toEqual(['A', 'D', 'B', 'C']);
        expect(labels(groups(places, { sortBy: 'avgRating', order: 'asc' }))).toEqual(['B', 'A', 'D', 'C']);
        expect(labels(groups(places, { sortBy: 'totalReviews' }))).toEqual(['B', 'C', 'A', 'D']);
        expect(labels(groups(places, { sortBy: 'medianReviews', order: 'asc' }))).toEqual(['A', 'D', 'C', 'B']);
        expect(labels(groups(places, { sortBy: 'name', order: 'asc' }))).toEqual(['A', 'B', 'C', 'D']);
        expect(labels(groups(places, { sortBy: 'name' }))).toEqual(['D', 'C', 'B', 'A']);
    });
});
