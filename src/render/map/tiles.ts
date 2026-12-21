/** Which tiles cover the points of the map (research R7, data-model.md Basemap). */
import { isValidPoint, pixelBounds, TILE_SIZE, type Point } from './projection.js';

export const MAP_MAX_TILES = 24;
export const MAP_MIN_ZOOM = 9;
export const MAP_MAX_ZOOM = 16;
/** Pixels kept around the points. */
export const MAP_PADDING = 32;
/** Smallest area shown, so a single place still shows its streets. */
export const MAP_MIN_WIDTH = 768;
export const MAP_MIN_HEIGHT = 512;

export interface TilePlan {
    zoom: number;
    tiles: { x: number; y: number }[];
    /** Global pixel of the top-left corner of the first tile. */
    origin: { x: number; y: number };
}

export type TilePlanResult = { ok: true; plan: TilePlan } | { ok: false; reason: 'no-points' | 'area-too-large' };

/** Valid points of the map rows; invalid coordinates are left out (and counted by the page). */
export function mapPoints(rows: readonly unknown[]): Point[] {
    return rows.flatMap((r) => {
        const o = typeof r === 'object' && r !== null ? (r as Record<string, unknown>) : {};
        // Zone rows (spec 007): the corners, so the tiles cover every cell.
        const corners = [
            { lat: o.south, lng: o.west },
            { lat: o.north, lng: o.east },
        ];
        if (corners.every(isValidPoint)) return corners.map((p) => ({ lat: p.lat as number, lng: p.lng as number }));
        const p = { lat: o.lat, lng: o.lng };
        return isValidPoint(p) ? [{ lat: p.lat, lng: p.lng }] : [];
    });
}

/** Largest zoom between MAP_MIN_ZOOM and MAP_MAX_ZOOM whose tile grid covers the points with ≤ MAP_MAX_TILES. */
export function planTiles(points: readonly Point[], maxTiles = MAP_MAX_TILES): TilePlanResult {
    if (points.length === 0) return { ok: false, reason: 'no-points' };
    for (let zoom = MAP_MAX_ZOOM; zoom >= MAP_MIN_ZOOM; zoom--) {
        const b = pixelBounds(points, zoom);
        const cx = (b.minX + b.maxX) / 2;
        const cy = (b.minY + b.maxY) / 2;
        const halfW = Math.max((b.maxX - b.minX) / 2 + MAP_PADDING, MAP_MIN_WIDTH / 2);
        const halfH = Math.max((b.maxY - b.minY) / 2 + MAP_PADDING, MAP_MIN_HEIGHT / 2);
        const last = 2 ** zoom - 1;
        const x0 = Math.max(0, Math.floor((cx - halfW) / TILE_SIZE));
        const x1 = Math.min(last, Math.floor((cx + halfW) / TILE_SIZE));
        const y0 = Math.max(0, Math.floor((cy - halfH) / TILE_SIZE));
        const y1 = Math.min(last, Math.floor((cy + halfH) / TILE_SIZE));
        const count = (x1 - x0 + 1) * (y1 - y0 + 1);
        if (count > maxTiles) continue;
        const tiles: { x: number; y: number }[] = [];
        for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) tiles.push({ x, y });
        return { ok: true, plan: { zoom, tiles, origin: { x: x0 * TILE_SIZE, y: y0 * TILE_SIZE } } };
    }
    return { ok: false, reason: 'area-too-large' };
}

/** Pixel frame of a plan at its zoom: the area drawn under the map. */
export interface MapFrame {
    zoom: number;
    origin: { x: number; y: number };
    width: number;
    height: number;
}

export function planFrame(plan: TilePlan): MapFrame {
    const xs = plan.tiles.map((t) => t.x);
    const ys = plan.tiles.map((t) => t.y);
    return {
        zoom: plan.zoom,
        origin: plan.origin,
        width: (Math.max(...xs) - Math.min(...xs) + 1) * TILE_SIZE,
        height: (Math.max(...ys) - Math.min(...ys) + 1) * TILE_SIZE,
    };
}

/** Vector tiles that cover the frame, at min(frame zoom, maxDataZoom) (spec 014 research R3). */
export function sourceTiles(frame: MapFrame, maxDataZoom: number): { zoom: number; tiles: { x: number; y: number }[] } {
    const zoom = Math.min(frame.zoom, maxDataZoom);
    const size = TILE_SIZE * 2 ** (frame.zoom - zoom);
    const x0 = Math.floor(frame.origin.x / size);
    const y0 = Math.floor(frame.origin.y / size);
    const x1 = Math.floor((frame.origin.x + frame.width - 1) / size);
    const y1 = Math.floor((frame.origin.y + frame.height - 1) / size);
    const tiles: { x: number; y: number }[] = [];
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) tiles.push({ x, y });
    return { zoom, tiles };
}
