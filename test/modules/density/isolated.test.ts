import { describe, expect, it } from 'vitest';
import { findIsolated } from '../../../src/modules/density/isolated.js';
import { milano, newYork } from '../helpers.js';
import { inCell, placeAt } from './helpers.js';

describe('isolated places (research R3)', () => {
    it('excludes none on both real fixtures', () => {
        for (const r of [milano(), newYork()]) expect(findIsolated(r.places.map((p) => p.location)).size).toBe(0);
    });

    it('excludes a place in another city', () => {
        const places = [...inCell(0, 0, 10), ...inCell(3, 2, 10), ...inCell(-2, 4, 10), placeAt(0, -45_000)];
        expect([...findIsolated(places.map((p) => p.location))]).toEqual([30]);
    });

    it('excludes nobody when more than 5% would go (several far groups)', () => {
        const places = [...inCell(0, 0, 20), ...inCell(60, 0, 3)];
        expect(findIsolated(places.map((p) => p.location)).size).toBe(0);
    });

    it('keeps places within 15 km whatever the spread', () => {
        const places = [...inCell(0, 0, 40), placeAt(14_000, 0)];
        expect(findIsolated(places.map((p) => p.location)).size).toBe(0);
    });
});
