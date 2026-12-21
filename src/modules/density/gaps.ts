/** Empty zones surrounded by populated zones (spec 007, research R5). */
import { DENSITY } from './config.js';
import { cellKey, type Cell, type Extent } from './grid.js';

export interface GapCell extends Cell {
    populatedNeighbors: number;
}

/**
 * Empty cells inside the extent with at least GAP_MIN_NEIGHBORS populated neighbors (N, S, E, W), in grid order
 * (row from north, then column), at most MAX_GAPS.
 */
export function findGaps(populated: ReadonlySet<string>, extent: Extent): GapCell[] {
    const gaps: GapCell[] = [];
    for (let cy = extent.maxCy; cy >= extent.minCy; cy--) {
        for (let cx = extent.minCx; cx <= extent.maxCx; cx++) {
            if (populated.has(cellKey({ cx, cy }))) continue;
            const neighbors = [
                { cx, cy: cy + 1 },
                { cx, cy: cy - 1 },
                { cx: cx + 1, cy },
                { cx: cx - 1, cy },
            ].filter((n) => populated.has(cellKey(n))).length;
            if (neighbors >= DENSITY.GAP_MIN_NEIGHBORS) gaps.push({ cx, cy, populatedNeighbors: neighbors });
            if (gaps.length >= DENSITY.MAX_GAPS) return gaps;
        }
    }
    return gaps;
}
