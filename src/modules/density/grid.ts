/** Square zones on a local equirectangular projection (spec 007, research R1, R2). Pure and deterministic. */
import { DENSITY } from './config.js';

export interface LatLng {
    lat: number;
    lng: number;
}

export interface Projection {
    refLat: number;
    /** Meters per degree of latitude and of longitude at the reference latitude. */
    mLat: number;
    mLng: number;
}

export interface Cell {
    cx: number;
    cy: number;
}

export interface Extent {
    minCx: number;
    maxCx: number;
    minCy: number;
    maxCy: number;
}

const M_PER_DEG = 111_320;

export function median(values: readonly number[]): number {
    if (values.length === 0) return 0;
    const s = [...values].sort((a, b) => a - b);
    const m = s.length >> 1;
    return s.length % 2 === 1 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** Projection centered on the median latitude of the points. */
export function projection(points: readonly LatLng[]): Projection {
    const refLat = median(points.map((p) => p.lat));
    // Guard against the poles: the grid stays defined, if distorted (spec edge case).
    const cos = Math.max(Math.cos((refLat * Math.PI) / 180), 0.01);
    return { refLat, mLat: M_PER_DEG, mLng: M_PER_DEG * cos };
}

export const cellOf = (p: LatLng, proj: Projection, size: number): Cell => ({
    cx: Math.floor((p.lng * proj.mLng) / size),
    cy: Math.floor((p.lat * proj.mLat) / size),
});

export const cellKey = (c: Cell): string => `${c.cx}:${c.cy}`;

/** Indices of the points in each cell, keyed by `cx:cy`. */
export function assignCells(points: readonly LatLng[], proj: Projection, size: number): Map<string, number[]> {
    const cells = new Map<string, number[]>();
    points.forEach((p, i) => {
        const key = cellKey(cellOf(p, proj, size));
        const list = cells.get(key);
        if (list) list.push(i);
        else cells.set(key, [i]);
    });
    return cells;
}

export const parseKey = (key: string): Cell => {
    const [cx, cy] = key.split(':').map(Number);
    return { cx: cx!, cy: cy! };
};

export function extentOf(cells: Iterable<Cell>): Extent {
    const e = { minCx: Infinity, maxCx: -Infinity, minCy: Infinity, maxCy: -Infinity };
    for (const c of cells) {
        e.minCx = Math.min(e.minCx, c.cx);
        e.maxCx = Math.max(e.maxCx, c.cx);
        e.minCy = Math.min(e.minCy, c.cy);
        e.maxCy = Math.max(e.maxCy, c.cy);
    }
    return e;
}

export const extentCells = (e: Extent): number => (e.maxCx - e.minCx + 1) * (e.maxCy - e.minCy + 1);

/** 0 → A, 25 → Z, 26 → AA. */
export function columnLetters(n: number): string {
    let s = '';
    let k = n;
    do {
        s = String.fromCharCode(65 + (k % 26)) + s;
        k = Math.floor(k / 26) - 1;
    } while (k >= 0);
    return s;
}

/** Readable reference: columns from west, rows from north, counted in the extent ("B3"). */
export const cellRef = (c: Cell, e: Extent): string => `${columnLetters(c.cx - e.minCx)}${e.maxCy - c.cy + 1}`;

/** Bounds of a cell in degrees, rounded to 7 decimals. */
export function cellBounds(c: Cell, proj: Projection, size: number) {
    const r = (x: number) => Math.round(x * 1e7) / 1e7;
    return {
        south: r((c.cy * size) / proj.mLat),
        north: r(((c.cy + 1) * size) / proj.mLat),
        west: r((c.cx * size) / proj.mLng),
        east: r(((c.cx + 1) * size) / proj.mLng),
    };
}

export interface CellSizeChoice {
    size: number;
    /** The requested size, or every candidate, exceeded MAX_GRID_CELLS: a larger side was used. */
    raised: boolean;
}

function judgeableCount(cells: Map<string, number[]>): number {
    let n = 0;
    for (const members of cells.values()) if (members.length >= DENSITY.MIN_ZONE_PLACES) n++;
    return n;
}

/**
 * Zone side (research R2). Requested: that size, raised to the next candidate while the grid has more than
 * MAX_GRID_CELLS cells. Automatic: the candidate with the most judgeable zones, ties to the smaller.
 */
export function chooseCellSize(points: readonly LatLng[], proj: Projection, requested?: number): CellSizeChoice {
    const fits = (size: number) => {
        const cells = assignCells(points, proj, size);
        return { cells, ok: extentCells(extentOf([...cells.keys()].map(parseKey))) <= DENSITY.MAX_GRID_CELLS };
    };
    const largest = DENSITY.CANDIDATE_SIZES[DENSITY.CANDIDATE_SIZES.length - 1]!;
    if (requested !== undefined) {
        const sizes = [requested, ...DENSITY.CANDIDATE_SIZES.filter((s) => s > requested)];
        for (const size of sizes) if (fits(size).ok) return { size, raised: size !== requested };
        return { size: Math.max(requested, largest), raised: true };
    }
    let best: { size: number; judgeable: number } | undefined;
    for (const size of DENSITY.CANDIDATE_SIZES) {
        const { cells, ok } = fits(size);
        if (!ok) continue;
        const judgeable = judgeableCount(cells);
        if (best === undefined || judgeable > best.judgeable) best = { size, judgeable };
    }
    return best ? { size: best.size, raised: false } : { size: largest, raised: true };
}
