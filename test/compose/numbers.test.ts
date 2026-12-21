import { describe, expect, it } from 'vitest';
import { unusedNumbers } from '../../src/compose/select/numbers.js';

const runs = (...params: Record<string, unknown>[]) => params.map((p) => ({ params: p }));

describe('numbers of the question left out of the settings (009 real runs)', () => {
    it('finds the rating that no setting uses', () => {
        const q = 'Restaurants with at least 1,000 reviews and a rating below 4.5, most reviewed first';
        expect(unusedNumbers(q, runs({ reviews: { atLeast: 1000 }, topK: 10 }))).toEqual(['4.5']);
        expect(unusedNumbers(q, runs({ reviews: { atLeast: 1000 }, rating: { below: 4.5 } }))).toEqual([]);
    });

    it('reads Italian and English separators both ways', () => {
        const used = runs({ reviews: { atLeast: 1000 }, rating: { below: 4.5 } });
        expect(unusedNumbers('almeno 1.000 recensioni e voto sotto 4,5', used)).toEqual([]);
        expect(unusedNumbers('almeno 1 000 recensioni', used)).toEqual([]);
        expect(unusedNumbers('voto sotto 4,5', runs({ rating: { below: 4 } }))).toEqual(['4,5']);
    });

    it('matches thousands words, dates and periods written in weeks, months or years', () => {
        expect(unusedNumbers('more than 1k ads', runs({ minAds: 1000 }))).toEqual([]);
        expect(unusedNumbers('running for 3 months', runs({ minDays: 90 }))).toEqual([]);
        expect(unusedNumbers('attivi da 2 settimane', runs({ minDays: 14 }))).toEqual([]);
        expect(unusedNumbers('partiti dal 2026', runs({ startedFrom: '2026-01-01' }))).toEqual([]);
        expect(unusedNumbers('partiti dal 2025', runs({ startedFrom: '2026-01-01' }))).toEqual(['2025']);
    });

    it('gives nothing for a question without numbers and lists each number once', () => {
        expect(unusedNumbers('farmacie senza sito web', runs({}))).toEqual([]);
        expect(unusedNumbers('top 5, really 5', runs({ topK: 10 }))).toEqual(['5']);
    });
});
