import { describe, expect, it } from 'vitest';
import { matchPlaceholder, numbersInText, parseWritten } from '../../src/compose/layout/numbers-in-text.js';
import { createCatalog } from '../../src/modules/index.js';
import { createResultStore } from '../../src/modules/store.js';
import { italian } from './helpers.js';

const catalog = createCatalog();

function placeholdersFor(params: object) {
    const store = createResultStore();
    catalog.run({ module: 'longevity', params }, italian.ads, italian.quality, store);
    const keys = store.numericKeys().filter((k) => /\.(metrics|params)\./.test(k));
    return (written: string, locale = 'it-IT') => matchPlaceholder(written, keys, store, catalog, locale);
}

describe('numbers in text', () => {
    it('finds numbers outside placeholders and not glued to letters', () => {
        expect(
            numbersInText('Top 5 annunci, {{longevity.params.topK}} in tutto, pagina B3, 1.250 copie, 35%').map(
                (n) => n.raw,
            ),
        ).toEqual(['5', '1.250', '35%']);
    });

    it('reads written numbers in the report locale', () => {
        expect(parseWritten('1.000', 'it-IT')).toEqual({ value: 1000, percent: false });
        expect(parseWritten('1,000', 'en-US')).toEqual({ value: 1000, percent: false });
        expect(parseWritten('4,5', 'it-IT')).toEqual({ value: 4.5, percent: false });
        expect(parseWritten('35%', 'it-IT')).toEqual({ value: 35, percent: true });
    });

    it('matches a setting, a grouped number and a rounded percentage to their placeholder', () => {
        const match = placeholdersFor({ topK: 7 });
        expect(match('7')).toBe('longevity.params.topK');
        expect(match('1.047')).toBe('longevity.metrics.longestDays');
        expect(match('1,047', 'en-US')).toBe('longevity.metrics.longestDays');
        expect(match('74%')).toBe('longevity.metrics.over90Share');
    });

    it('never guesses: no match, or a value shared by two placeholders, gives nothing', () => {
        expect(placeholdersFor({})('987654')).toBeUndefined();
        expect(placeholdersFor({ minDays: 10, topK: 10 })('10')).toBeUndefined();
    });
});
