import { readFileSync } from 'node:fs';

export type FixtureName = 'ads-curious-coder' | 'ads-apify-official';
export type Row = Record<string, unknown>;

/** When the fixtures were collected: running days are counted up to this moment. */
export const COLLECTED_AT = '2026-12-21T21:20:00.000Z';

/** Loads a JSON fixture from `test/fixtures/` by name (without extension). Returns a fresh copy each call. */
export function loadFixture(name: FixtureName): Row[] {
    return JSON.parse(readFileSync(new URL(`../fixtures/${name}.json`, import.meta.url), 'utf8')) as Row[];
}

/** 121 real rows of curious_coder/facebook-ads-library-scraper: sports and mattress brands, one private page. */
export const curiousRows = (): Row[] => loadFixture('ads-curious-coder');

/** 20 real rows of apify/facebook-ads-scraper (another format, no reach data). */
export const officialRows = (): Row[] => loadFixture('ads-apify-official');

/** Rows that are not ads: what a Google Maps dataset looks like. */
export const mapsRows = (count = 10): Row[] =>
    Array.from({ length: count }, (_, i) => ({
        placeId: `place-${i}`,
        title: `Pizzeria ${i}`,
        categoryName: 'Pizza restaurant',
        location: { lat: 45.4, lng: 9.2 },
    }));
