import { readFileSync } from 'node:fs';

export type FixtureName =
    'milano-ristoranti-farmacie' | 'new-york-restaurants' | 'synthetic/not-google-maps' | 'synthetic/edge-cases';

/** Loads a JSON fixture from `test/fixtures/` by name (without extension). Returns a fresh copy each call. */
export function loadFixture(name: FixtureName): Array<Record<string, unknown>> {
    const url = new URL(`../fixtures/${name}.json`, import.meta.url);
    return JSON.parse(readFileSync(url, 'utf8')) as Array<Record<string, unknown>>;
}

/** Milano rows, the real scraper output used as the main fixture. */
export function milanoRows(): Array<Record<string, unknown>> {
    return loadFixture('milano-ristoranti-farmacie');
}

/** New York rows, the real English-locale scraper output (US places, hours with AM/PM and U+202F). */
export function newYorkRows(): Array<Record<string, unknown>> {
    return loadFixture('new-york-restaurants');
}
