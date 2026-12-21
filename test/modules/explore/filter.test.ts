import { describe, expect, it } from 'vitest';
import { filterPlaces } from '../../../src/modules/explore/filter.js';
import { fullProfile, makePlace } from '../helpers.js';
import { exploreParams } from './helpers.js';

const ids = (places: { id: string }[]) => places.map((p) => p.id);
const run = (places: Parameters<typeof filterPlaces>[0], raw: Record<string, unknown>, profile = fullProfile()) =>
    filterPlaces(places, exploreParams(raw), profile);

describe('filters (US2, FR-001, research R2)', () => {
    const pizza = makePlace({
        id: 'pizza',
        name: 'Pizzeria Già',
        category: 'Pizza restaurant',
        categories: ['Pizza restaurant', 'Restaurant'],
        rating: 4.2,
        reviewsCount: 1200,
        postalCode: ' 10309 ',
        neighborhood: 'Great  Kills',
    });
    const pharmacy = makePlace({
        id: 'pharmacy',
        name: 'Farmacia Centrale',
        category: 'Farmacia',
        categories: ['Farmacia'],
        rating: 4.0,
        reviewsCount: 50,
        website: null,
        phone: '  ',
        unclaimed: true,
        hours: null,
        postalCode: '20121',
    });
    const sushi = makePlace({
        id: 'sushi',
        name: 'SUSHI bar',
        category: 'Sushi restaurant',
        categories: ['Sushi restaurant'],
        rating: 4.5,
        reviewsCount: 9,
        postalCode: '10312',
        neighborhood: 'Tottenville',
    });
    const all = [pizza, pharmacy, sushi];

    it('categories in and out, primary or additional, case-insensitive', () => {
        expect(ids(run(all, { categories: ['restaurant'] }).matched)).toEqual(['pizza']);
        expect(ids(run(all, { excludeCategories: ['FARMACIA'] }).matched)).toEqual(['pizza', 'sushi']);
    });

    it('rating.atLeast is inclusive, rating.below exclusive; same for reviews', () => {
        expect(ids(run(all, { rating: { atLeast: 4.2 } }).matched)).toEqual(['pizza', 'sushi']);
        expect(ids(run(all, { rating: { below: 4.2 } }).matched)).toEqual(['pharmacy']);
        expect(ids(run(all, { reviews: { atLeast: 50 } }).matched)).toEqual(['pizza', 'pharmacy']);
        expect(ids(run(all, { reviews: { below: 50 } }).matched)).toEqual(['sushi']);
        expect(ids(run(all, { reviews: { atLeast: 10, below: 1200 } }).matched)).toEqual(['pharmacy']);
    });

    it('has and lacks website, phone, hours, claimed (blank phone counts as absent)', () => {
        expect(ids(run(all, { lacks: ['website'] }).matched)).toEqual(['pharmacy']);
        expect(ids(run(all, { lacks: ['phone'] }).matched)).toEqual(['pharmacy']);
        expect(ids(run(all, { lacks: ['hours'] }).matched)).toEqual(['pharmacy']);
        expect(ids(run(all, { has: ['claimed', 'website'] }).matched)).toEqual(['pizza', 'sushi']);
        expect(ids(run(all, { lacks: ['claimed'] }).matched)).toEqual(['pharmacy']);
    });

    it('postal codes and neighborhoods after trim, lower case and space collapse', () => {
        expect(ids(run(all, { postalCodes: ['10309', '10312'] }).matched)).toEqual(['pizza', 'sushi']);
        expect(ids(run(all, { neighborhoods: ['great kills'] }).matched)).toEqual(['pizza']);
    });

    it('name search ignores case and accents', () => {
        expect(ids(run(all, { nameContains: 'gia' }).matched)).toEqual(['pizza']);
        expect(ids(run(all, { nameContains: 'Sushi' }).matched)).toEqual(['sushi']);
    });

    it('combines every filter with "and"', () => {
        expect(ids(run(all, { has: ['website'], rating: { atLeast: 4.3 } }).matched)).toEqual(['sushi']);
        expect(run(all, { categories: ['Farmacia'], has: ['website'] }).matched).toEqual([]);
    });
});

describe('missing values (US2, FR-002, research R2)', () => {
    const noRating = makePlace({ id: 'a', rating: null, reviewsCount: null });
    const unknownClaim = makePlace({ id: 'b', unclaimed: null });
    const ok = makePlace({ id: 'c', rating: 3.5 });

    it('a missing value never passes and is counted per field', () => {
        const out = run([noRating, unknownClaim, ok], {
            rating: { below: 4 },
            reviews: { atLeast: 1 },
            has: ['claimed'],
        });
        expect(ids(out.matched)).toEqual(['c']);
        expect(out.missing).toEqual({ rating: 1, reviewsCount: 1, claimed: 1 });
        expect(out.missingExcluded).toBe(2);
    });

    it('a place without postal code does not pass a postal code filter and is counted', () => {
        const out = run([makePlace({ postalCode: null })], { postalCodes: ['20121'] });
        expect(out.matched).toEqual([]);
        expect(out.missing).toEqual({ postalCode: 1 });
    });

    it('a presence filter on a field collected for no place is not applied and reported', () => {
        const places = [makePlace({ website: null }), makePlace({ website: null })];
        const out = run(places, { lacks: ['website'] }, fullProfile({ website: 0 }));
        expect(out.matched).toHaveLength(2);
        expect(out.notCollected).toEqual(['website']);
    });
});
