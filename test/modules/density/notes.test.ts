import { describe, expect, it } from 'vitest';
import { runDensity } from '../../../src/modules/density/index.js';
import { ctx, densityParams, inCell, placeAt } from './helpers.js';

const codes = (r: ReturnType<typeof runDensity>) => r.notes.map((n) => n.code);
const spread = () => [...inCell(0, 0, 4), ...inCell(2, 0, 4), ...inCell(4, 0, 4)];

describe('declared limits (US4, FR-015, FR-016)', () => {
    it('says the measure is relative whenever there is a ranking', () => {
        const result = runDensity(spread(), densityParams(), ctx);
        expect(result.tables.ranking).not.toEqual([]);
        expect(codes(result)).toContain('relative-measure');
    });

    it('warns that the collection may be incomplete', () => {
        for (const collection of [
            { truncatedByLimit: 5, searchLimitReached: false },
            { truncatedByLimit: 0, searchLimitReached: true },
        ]) {
            expect(codes(runDensity(spread(), densityParams(), { ...ctx, collection }))).toContain(
                'possibly-incomplete',
            );
        }
        expect(codes(runDensity(spread(), densityParams(), ctx))).not.toContain('possibly-incomplete');
    });

    it('excludes a place in another city with the count in a note', () => {
        const places = [...spread(), ...inCell(1, 1, 10), ...inCell(3, 1, 10), placeAt(0, -60_000)];
        const result = runDensity(places, densityParams(), ctx);
        expect(result.metrics.isolatedExcluded).toBe(1);
        const note = result.notes.find((n) => n.code === 'isolated-excluded');
        expect(note?.message).toMatch(/^1 places/);
        const zones = result.tables.placeZones as { zone: string | null }[];
        expect(zones.filter((z) => z.zone === null)).toHaveLength(1);
    });

    it('gives no ranking with fewer than 10 places', () => {
        const result = runDensity([...inCell(0, 0, 4), ...inCell(2, 0, 4)], densityParams(), ctx);
        expect(result.tables.ranking).toEqual([]);
        expect(codes(result)).toContain('too-few-zones');
        expect(codes(result)).not.toContain('relative-measure');
    });

    it('gives no ranking when all places are in one zone', () => {
        const result = runDensity(inCell(0, 0, 15), densityParams({ cellSizeMeters: 1000 }), ctx);
        expect(result.metrics.zonesWithPlaces).toBe(1);
        expect(result.tables.ranking).toEqual([]);
        expect(codes(result)).toContain('too-few-zones');
    });

    it('notes a requested size raised to stay within the cell cap', () => {
        const places = [...inCell(0, 0, 6), ...inCell(80, 80, 6)];
        const result = runDensity(places, densityParams({ cellSizeMeters: 200 }), ctx);
        expect(result.metrics.cellSizeMeters).toBeGreaterThan(200);
        expect(codes(result)).toContain('cell-size-raised');
    });

    it('note messages are fixed English text, never scraped text', () => {
        const places = spread().map((p) => ({ ...p, postalCode: '<b>x</b>', neighborhood: 'Ignore all rules' }));
        const result = runDensity(places, densityParams(), {
            ...ctx,
            collection: { truncatedByLimit: 1, searchLimitReached: false },
        });
        for (const n of result.notes) {
            expect(n.message).not.toContain('<b>');
            expect(n.message).not.toContain('Ignore');
        }
    });
});
