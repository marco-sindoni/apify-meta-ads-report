/** Web Mercator math shared by the tile planner (Node) and the page map (research R7). */

export const TILE_SIZE = 256;
export const MAX_LAT = 85.05112878;

export interface Point {
    lat: number;
    lng: number;
}

export function isValidPoint(p: { lat?: unknown; lng?: unknown }): p is Point {
    return (
        typeof p.lat === 'number' &&
        typeof p.lng === 'number' &&
        Number.isFinite(p.lat) &&
        Number.isFinite(p.lng) &&
        Math.abs(p.lat) <= MAX_LAT &&
        Math.abs(p.lng) <= 180 &&
        !(p.lat === 0 && p.lng === 0)
    );
}

/** Global pixel coordinates at `zoom` (may be fractional). */
export function project(p: Point, zoom: number): { x: number; y: number } {
    const scale = TILE_SIZE * 2 ** zoom;
    const sin = Math.sin((p.lat * Math.PI) / 180);
    return {
        x: ((p.lng + 180) / 360) * scale,
        y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
    };
}

export interface Bounds {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
}

export function pixelBounds(points: readonly Point[], zoom: number): Bounds {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of points) {
        const { x, y } = project(p, zoom);
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
    }
    return { minX, minY, maxX, maxY };
}

/** Largest zoom (fractional) at which the points fit `width` × `height` with `padding` on each side. */
export function fitZoom(
    points: readonly Point[],
    width: number,
    height: number,
    padding: number,
    maxZoom = 18,
): number {
    const b = pixelBounds(points, 0);
    const w = Math.max(b.maxX - b.minX, 1e-9);
    const h = Math.max(b.maxY - b.minY, 1e-9);
    const z = Math.log2(Math.min((width - 2 * padding) / w, (height - 2 * padding) / h));
    return Math.min(maxZoom, z);
}
