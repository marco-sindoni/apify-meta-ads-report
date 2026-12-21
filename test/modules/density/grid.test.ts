import { describe, expect, it } from 'vitest';
import {
    assignCells,
    cellBounds,
    cellOf,
    cellRef,
    chooseCellSize,
    columnLetters,
    extentOf,
    parseKey,
    projection,
} from '../../../src/modules/density/grid.js';
import { runDensity } from '../../../src/modules/density/index.js';
import { milano, newYork } from '../helpers.js';
import { ctx, densityParams, inCell } from './helpers.js';

describe('grid (research R1)', () => {
    it('writes column letters like a spreadsheet', () => {
        expect([0, 1, 25, 26, 27, 51, 52, 701, 702].map(columnLetters)).toEqual([
            'A',
            'B',
            'Z',
            'AA',
            'AB',
            'AZ',
            'BA',
            'ZZ',
            'AAA',
        ]);
    });

    it('numbers rows from north and columns from west inside the extent', () => {
        const extent = { minCx: 10, maxCx: 12, minCy: 5, maxCy: 7 };
        expect(cellRef({ cx: 10, cy: 7 }, extent)).toBe('A1');
        expect(cellRef({ cx: 12, cy: 5 }, extent)).toBe('C3');
        expect(cellRef({ cx: 11, cy: 6 }, extent)).toBe('B2');
    });

    it('gives cells of side² area at the fixtures latitudes, containing their points', () => {
        for (const r of [milano(), newYork()]) {
            const points = r.places.map((p) => p.location);
            const proj = projection(points);
            for (const p of points) {
                const b = cellBounds(cellOf(p, proj, 1000), proj, 1000);
                expect(p.lat).toBeGreaterThanOrEqual(b.south - 1e-7);
                expect(p.lat).toBeLessThanOrEqual(b.north + 1e-7);
                expect(p.lng).toBeGreaterThanOrEqual(b.west - 1e-7);
                expect(p.lng).toBeLessThanOrEqual(b.east + 1e-7);
                // Real size of the cell on the ground: within 1% of 1 km on each side.
                const mid = (b.south + b.north) / 2;
                const height = (b.north - b.south) * 111_320;
                const width = (b.east - b.west) * 111_320 * Math.cos((mid * Math.PI) / 180);
                expect(Math.abs(height - 1000)).toBeLessThan(10);
                expect(Math.abs(width - 1000)).toBeLessThan(10);
            }
        }
    });

    it('assigns every point to exactly one cell, deterministically', () => {
        const points = milano().places.map((p) => p.location);
        const proj = projection(points);
        const a = assignCells(points, proj, 1000);
        const b = assignCells(points, proj, 1000);
        expect([...a]).toEqual([...b]);
        expect([...a.values()].flat().sort((x, y) => x - y)).toEqual(points.map((_, i) => i));
    });
});

describe('automatic zone size (research R2)', () => {
    it('picks the candidate with most zones of at least 3 places on the fixtures', () => {
        for (const [r, expected] of [
            [milano(), 1000],
            [newYork(), 1000],
        ] as const) {
            const points = r.places.map((p) => p.location);
            expect(chooseCellSize(points, projection(points))).toEqual({ size: expected, raised: false });
        }
    });

    it('prefers the smaller size on ties', () => {
        // Two clusters of 3 places: 500 m and larger candidates all give 2 judgeable zones (250 m splits them).
        const places = [...inCell(0, 0, 3), ...inCell(2, 2, 3)];
        const points = places.map((p) => p.location);
        expect(chooseCellSize(points, projection(points)).size).toBe(500);
    });

    it('uses a requested size, raised while the grid has more than 2,500 cells', () => {
        const points = [...inCell(0, 0, 3), ...inCell(60, 60, 3)].map((p) => p.location);
        const proj = projection(points);
        expect(chooseCellSize(points, proj, 5000)).toEqual({ size: 5000, raised: false });
        // 200 m cells over 60 km × 60 km are far over the cap: raised to the first candidate that fits.
        const raised = chooseCellSize(points, proj, 200);
        expect(raised.raised).toBe(true);
        const cells = assignCells(points, proj, raised.size);
        const e = extentOf([...cells.keys()].map(parseKey));
        expect((e.maxCx - e.minCx + 1) * (e.maxCy - e.minCy + 1)).toBeLessThanOrEqual(2500);
    });

    it('reports the size used in the metrics', () => {
        const r = milano();
        expect(runDensity(r.places, densityParams(), { profile: r.quality.profile }).metrics.cellSizeMeters).toBe(1000);
        expect(runDensity(inCell(0, 0, 12), densityParams({ cellSizeMeters: 700 }), ctx).metrics.cellSizeMeters).toBe(
            700,
        );
    });
});
