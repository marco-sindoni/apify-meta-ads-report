/** Places far from the main group (spec 007, research R3). */
import { DENSITY } from './config.js';
import { median, projection, type LatLng } from './grid.js';

function quantile(sorted: readonly number[], q: number): number {
    if (sorted.length === 0) return 0;
    const pos = (sorted.length - 1) * q;
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

/**
 * Indices of isolated places: farther from the median point than max(15 km, Q3 + 3·IQR) of the distances.
 * None when they would be more than 5% of the places (several far groups, e.g. New York boroughs).
 */
export function findIsolated(points: readonly LatLng[]): Set<number> {
    if (points.length === 0) return new Set();
    const proj = projection(points);
    const center = { lat: proj.refLat, lng: median(points.map((p) => p.lng)) };
    const dist = points.map((p) => Math.hypot((p.lat - center.lat) * proj.mLat, (p.lng - center.lng) * proj.mLng));
    const sorted = [...dist].sort((a, b) => a - b);
    const q1 = quantile(sorted, 0.25);
    const q3 = quantile(sorted, 0.75);
    const { minKm, iqrFactor, maxShare } = DENSITY.ISOLATION;
    const threshold = Math.max(minKm * 1000, q3 + iqrFactor * (q3 - q1));
    const isolated = new Set<number>();
    dist.forEach((d, i) => {
        if (d > threshold) isolated.add(i);
    });
    return isolated.size > points.length * maxShare ? new Set() : isolated;
}
