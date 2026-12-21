import { describe, expect, it } from 'vitest';
import { matchPlaceholder, numbersInText, parseWritten } from '../../src/compose/layout/numbers-in-text.js';
import { createCatalog } from '../../src/modules/index.js';
import { createResultStore } from '../../src/modules/store.js';
import { milano } from '../modules/helpers.js';

const catalog = createCatalog();
const mi = milano();
const store = createResultStore();
catalog.run({ module: 'density', params: { categories: ['Farmacia'], topK: 7 } }, mi.places, mi.quality, store);
catalog.run(
    { module: 'hours', params: { categories: ['Farmacia'], fromHour: 21, toHour: 24 } },
    mi.places,
    mi.quality,
    store,
);
const placeholders = store.numericKeys().filter((k) => /\.(metrics|params)\./.test(k));

describe('numbers in text (spec 012, research R6)', () => {
    it('finds numbers outside placeholders and not glued to letters', () => {
        expect(
            numbersInText('Top 5 zone, {{density.params.topK}} in tutto, zona B3, 1.250 recensioni, 35%').map(
                (n) => n.raw,
            ),
        ).toEqual(['5', '1.250', '35%']);
        expect(numbersInText('aperte dopo le 22:00')[0]?.raw).toBe('22:00');
    });

    it('reads written numbers in the report locale', () => {
        expect(parseWritten('1.000', 'it-IT')).toEqual({ value: 1000, percent: false });
        expect(parseWritten('1,000', 'en-US')).toEqual({ value: 1000, percent: false });
        expect(parseWritten('4,5', 'it-IT')).toEqual({ value: 4.5, percent: false });
        expect(parseWritten('4.5', 'en-US')).toEqual({ value: 4.5, percent: false });
        expect(parseWritten('35%', 'en-US')).toEqual({ value: 35, percent: true });
        expect(parseWritten('22:00', 'it-IT')).toBeUndefined();
    });

    it('maps a number to the only placeholder with that value', () => {
        expect(matchPlaceholder('7', placeholders, store, catalog, 'it-IT')).toBe('density.params.topK');
        // 21 is both the fromHour setting and the windowStart metric: ambiguous, never replaced.
        expect(store.get('hours.metrics.windowStart')).toBe(21);
        expect(matchPlaceholder('21', placeholders, store, catalog, 'it-IT')).toBeUndefined();
    });

    it('never guesses: no match, or a value shared by two placeholders, gives nothing', () => {
        expect(matchPlaceholder('987654', placeholders, store, catalog, 'it-IT')).toBeUndefined();
        const shared = createResultStore();
        catalog.run(
            { module: 'leads', params: { categories: ['Farmacia'], topK: 10, minReviews: 10 } },
            mi.places,
            mi.quality,
            shared,
        );
        const keys = shared.numericKeys().filter((k) => /\.(metrics|params)\./.test(k));
        expect(matchPlaceholder('10', keys, shared, catalog, 'it-IT')).toBeUndefined();
    });
});
