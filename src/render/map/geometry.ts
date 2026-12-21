/** Plane geometry for the drawn map (spec 014 research R6): clipping, simplification, SVG path data. */

export interface Pt {
    x: number;
    y: number;
}

export interface Rect {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
}

/** Douglas-Peucker on an open or closed line; keeps the end points. */
export function simplify(points: readonly Pt[], tolerance: number): Pt[] {
    if (points.length <= 2) return [...points];
    const keep = new Uint8Array(points.length);
    keep[0] = 1;
    keep[points.length - 1] = 1;
    const sq = tolerance * tolerance;
    const stack: [number, number][] = [[0, points.length - 1]];
    while (stack.length) {
        const [first, last] = stack.pop()!;
        const a = points[first]!;
        const b = points[last]!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = dx * dx + dy * dy;
        let maxD = -1;
        let index = -1;
        for (let i = first + 1; i < last; i++) {
            const p = points[i]!;
            let d: number;
            if (len === 0) d = (p.x - a.x) ** 2 + (p.y - a.y) ** 2;
            else {
                const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len));
                d = (p.x - a.x - t * dx) ** 2 + (p.y - a.y - t * dy) ** 2;
            }
            if (d > maxD) {
                maxD = d;
                index = i;
            }
        }
        if (maxD > sq) {
            keep[index] = 1;
            stack.push([first, index], [index, last]);
        }
    }
    return points.filter((_, i) => keep[i]);
}

const inside = (p: Pt, r: Rect) => p.x >= r.minX && p.x <= r.maxX && p.y >= r.minY && p.y <= r.maxY;

/** Liang-Barsky segment clip; undefined when the segment is outside. */
function clipSegment(a: Pt, b: Pt, r: Rect): [Pt, Pt] | undefined {
    let t0 = 0;
    let t1 = 1;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const checks: [number, number][] = [
        [-dx, a.x - r.minX],
        [dx, r.maxX - a.x],
        [-dy, a.y - r.minY],
        [dy, r.maxY - a.y],
    ];
    for (const [p, q] of checks) {
        if (p === 0) {
            if (q < 0) return undefined;
        } else {
            const t = q / p;
            if (p < 0) {
                if (t > t1) return undefined;
                if (t > t0) t0 = t;
            } else {
                if (t < t0) return undefined;
                if (t < t1) t1 = t;
            }
        }
    }
    return [
        { x: a.x + t0 * dx, y: a.y + t0 * dy },
        { x: a.x + t1 * dx, y: a.y + t1 * dy },
    ];
}

/** Clips a polyline to the rectangle; may split it into several pieces. */
export function clipLine(points: readonly Pt[], r: Rect): Pt[][] {
    const out: Pt[][] = [];
    let current: Pt[] = [];
    for (let i = 1; i < points.length; i++) {
        const seg = clipSegment(points[i - 1]!, points[i]!, r);
        if (!seg) {
            if (current.length > 1) out.push(current);
            current = [];
            continue;
        }
        const [a, b] = seg;
        if (current.length === 0) current.push(a);
        else {
            const last = current[current.length - 1]!;
            if (last.x !== a.x || last.y !== a.y) {
                if (current.length > 1) out.push(current);
                current = [a];
            }
        }
        current.push(b);
        if (!inside(points[i]!, r)) {
            if (current.length > 1) out.push(current);
            current = [];
        }
    }
    if (current.length > 1) out.push(current);
    return out;
}

/** Sutherland-Hodgman clip of one ring to the rectangle. */
export function clipRing(ring: readonly Pt[], r: Rect): Pt[] {
    let pts = [...ring];
    const edges: [(p: Pt) => boolean, (a: Pt, b: Pt) => Pt][] = [
        [(p) => p.x >= r.minX, (a, b) => ({ x: r.minX, y: a.y + ((b.y - a.y) * (r.minX - a.x)) / (b.x - a.x) })],
        [(p) => p.x <= r.maxX, (a, b) => ({ x: r.maxX, y: a.y + ((b.y - a.y) * (r.maxX - a.x)) / (b.x - a.x) })],
        [(p) => p.y >= r.minY, (a, b) => ({ x: a.x + ((b.x - a.x) * (r.minY - a.y)) / (b.y - a.y), y: r.minY })],
        [(p) => p.y <= r.maxY, (a, b) => ({ x: a.x + ((b.x - a.x) * (r.maxY - a.y)) / (b.y - a.y), y: r.maxY })],
    ];
    for (const [isIn, cut] of edges) {
        if (pts.length === 0) break;
        const next: Pt[] = [];
        for (let i = 0; i < pts.length; i++) {
            const cur = pts[i]!;
            const prev = pts[(i + pts.length - 1) % pts.length]!;
            if (isIn(cur)) {
                if (!isIn(prev)) next.push(cut(prev, cur));
                next.push(cur);
            } else if (isIn(prev)) next.push(cut(prev, cur));
        }
        pts = next;
    }
    return pts;
}

export function ringArea(ring: readonly Pt[]): number {
    let a = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++)
        a += (ring[j]!.x + ring[i]!.x) * (ring[j]!.y - ring[i]!.y);
    return Math.abs(a / 2);
}

export function lineLength(points: readonly Pt[]): number {
    let len = 0;
    for (let i = 1; i < points.length; i++)
        len += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y);
    return len;
}

/** Number with at most one decimal and no trailing zeros. */
export function num(n: number): string {
    const r = Math.round(n * 10) / 10;
    return Object.is(r, -0) ? '0' : String(r);
}

/** Compact SVG path data: absolute move, relative lines computed from rounded points (no drift). */
export function pathData(points: readonly Pt[], close: boolean): string {
    if (points.length < 2) return '';
    const rounded = points.map((p) => ({ x: Math.round(p.x * 10), y: Math.round(p.y * 10) }));
    let d = `M${num(rounded[0]!.x / 10)} ${num(rounded[0]!.y / 10)}l`;
    let first = true;
    for (let i = 1; i < rounded.length; i++) {
        const dx = rounded[i]!.x - rounded[i - 1]!.x;
        const dy = rounded[i]!.y - rounded[i - 1]!.y;
        if (dx === 0 && dy === 0) continue;
        const sx = num(dx / 10);
        const sy = num(dy / 10);
        d += `${first || sx.startsWith('-') ? '' : ' '}${sx}${sy.startsWith('-') ? '' : ' '}${sy}`;
        first = false;
    }
    if (first) return '';
    return close ? `${d}z` : d;
}
