import { describe, expect, it } from 'vitest';
import { findGaps } from '../../../src/modules/density/gaps.js';
import { cellKey } from '../../../src/modules/density/grid.js';
import { runDensity } from '../../../src/modules/density/index.js';
import type { PossibleGap, RankedZone } from '../../../src/modules/density/schema.js';
import { newYork } from '../helpers.js';
import { ctx, densityParams, inCell } from './helpers.js';

const set = (cells: [number, number][]) => new Set(cells.map(([cx, cy]) => cellKey({ cx, cy })));

describe('possible gaps (US4, research R5)', () => {
    it('lists an empty cell with at least 3 populated neighbors, in grid order', () => {
        const populated = set([
            [0, 1],
            [1, 2],
            [2, 1],
            [1, 0],
            [3, 2],
        ]);
        const gaps = findGaps(populated, { minCx: 0, maxCx: 3, minCy: 0, maxCy: 2 });
        expect(gaps).toEqual([
            { cx: 2, cy: 2, populatedNeighbors: 3 },
            { cx: 1, cy: 1, populatedNeighbors: 4 },
        ]);
    });

    it('lists at most 20', () => {
        const cells: [number, number][] = [];
        for (let x = 0; x < 30; x++) for (let y = 0; y < 30; y++) if ((x + y) % 2 === 0) cells.push([x, y]);
        expect(findGaps(set(cells), { minCx: 0, maxCx: 29, minCy: 0, maxCy: 29 })).toHaveLength(20);
    });

    it('never ranks a gap and adds the note', () => {
        const places = [...inCell(0, 1, 3), ...inCell(1, 2, 3), ...inCell(2, 1, 3), ...inCell(1, 0, 3)];
        const result = runDensity(places, densityParams({ cellSizeMeters: 1000 }), ctx);
        const gaps = result.tables.gaps as PossibleGap[];
        expect(gaps).toHaveLength(1);
        expect(gaps[0]?.populatedNeighbors).toBe(4);
        expect((result.tables.ranking as RankedZone[]).map((z) => z.ref)).not.toContain(gaps[0]?.ref);
        expect(result.notes.map((n) => n.code)).toContain('possible-gaps');
        expect(result.metrics.possibleGaps).toBe(1);
    });

    it('does not flag the water between far groups in New York (automatic size)', () => {
        const r = newYork();
        const result = runDensity(r.places, densityParams(), { profile: r.quality.profile });
        const gaps = result.tables.gaps as PossibleGap[];
        // Staten Island, Manhattan and Queens are far apart: the bay and the harbour between them have no
        // populated neighbors on three sides. The only gaps are inland, in eastern Queens.
        expect(gaps.length).toBeGreaterThan(0);
        for (const g of gaps) {
            expect(g.lng).toBeGreaterThan(-73.85);
            expect(g.lat).toBeGreaterThan(40.7);
        }
    });
});
