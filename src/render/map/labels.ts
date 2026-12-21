/**
 * Names on the drawn map (spec 014 FR-002, FR-010, research R5). Names come from OpenStreetMap through the tiles:
 * untrusted text, always escaped. Labels are placed in priority order and never overlap.
 */
import { lineLength, num, pathData, type Pt, type Rect } from './geometry.js';

export const MAX_NAME_LENGTH = 60;

/** Characters that never reach the drawing: controls, bidi overrides and isolates, zero-width marks. */
// eslint-disable-next-line no-control-regex
const STRIP = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff\ufff9-\ufffb]/g;

/** Clean name for display, or undefined when nothing is left. Not escaped. */
export function cleanName(value: unknown): string | undefined {
    if (typeof value !== 'string') return undefined;
    const text = value.replace(STRIP, '').replace(/\s+/g, ' ').trim();
    if (!text) return undefined;
    const chars = [...text];
    return chars.length > MAX_NAME_LENGTH ? `${chars.slice(0, MAX_NAME_LENGTH - 1).join('')}…` : text;
}

export const escapeXml = (text: string): string =>
    text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');

/** Estimated width of a text line, generous so that labels do not touch. */
export const textWidth = (text: string, size: number): number => [...text].length * size * 0.6;

type Box = Rect;

const overlaps = (a: Box, b: Box) => a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY;

export class LabelPlacer {
    private readonly boxes: Box[] = [];
    private readonly placed = new Map<string, Pt[]>();
    private readonly defs: string[] = [];
    private readonly texts: string[] = [];
    private nextId = 0;

    constructor(
        private readonly frame: Rect,
        /** Frame pixels per display pixel. */
        private readonly scale: number,
    ) {}

    private free(boxes: Box[]): boolean {
        for (const b of boxes) {
            if (
                b.minX < this.frame.minX ||
                b.maxX > this.frame.maxX ||
                b.minY < this.frame.minY ||
                b.maxY > this.frame.maxY
            )
                return false;
            if (this.boxes.some((o) => overlaps(o, b))) return false;
        }
        return true;
    }

    /** Same name already written nearby (tiles repeat features near their edges; long roads come in pieces). */
    private repeated(name: string, at: Pt, distance: number): boolean {
        return (this.placed.get(name) ?? []).some((p) => Math.hypot(p.x - at.x, p.y - at.y) < distance);
    }

    private remember(name: string, at: Pt, boxes: Box[]) {
        this.boxes.push(...boxes);
        this.placed.set(name, [...(this.placed.get(name) ?? []), at]);
    }

    /** A centred label on a point; `cls` is a CSS class of the drawing. */
    point(name: string, at: Pt, displaySize: number, cls: string, caps = false): boolean {
        const size = displaySize * this.scale;
        const shown = caps ? name.toLocaleUpperCase() : name;
        const w = textWidth(shown, size) * (caps ? 1.25 : 1) + size;
        const box = { minX: at.x - w / 2, maxX: at.x + w / 2, minY: at.y - size * 0.7, maxY: at.y + size * 0.7 };
        if (this.repeated(name, at, 400 * this.scale) || !this.free([box])) return false;
        this.remember(name, at, [box]);
        this.texts.push(`<text class="${cls}" x="${num(at.x)}" y="${num(at.y)}">${escapeXml(shown)}</text>`);
        return true;
    }

    /** A label along a road; placed only on a stretch longer than the name and without sharp turns. */
    line(name: string, points: readonly Pt[], displaySize: number, cls: string): boolean {
        const size = displaySize * this.scale;
        const need = textWidth(name, size) + size * 2;
        const total = lineLength(points);
        if (total < need) return false;
        for (const f of [0.5, 0.3, 0.7]) {
            const piece = subLine(points, total * f - need / 2, total * f + need / 2);
            if (turning(piece) > Math.PI / 4) continue;
            const ordered = piece[piece.length - 1]!.x < piece[0]!.x ? [...piece].reverse() : piece;
            const mid = pointAt(ordered, need / 2);
            if (this.repeated(name, mid, 320 * this.scale)) return false;
            const boxes: Box[] = [];
            for (let d = 0; d <= need; d += size) {
                const p = pointAt(ordered, d);
                boxes.push({
                    minX: p.x - size * 0.6,
                    maxX: p.x + size * 0.6,
                    minY: p.y - size * 0.6,
                    maxY: p.y + size * 0.6,
                });
            }
            if (!this.free(boxes)) continue;
            this.remember(name, mid, boxes);
            const id = `l${this.nextId++}`;
            this.defs.push(`<path id="${id}" d="${pathData(ordered, false)}"/>`);
            this.texts.push(
                `<text class="${cls}" dy="${num(size * 0.35)}"><textPath href="#${id}" startOffset="50%">${escapeXml(name)}</textPath></text>`,
            );
            return true;
        }
        return false;
    }

    svg(): { defs: string; texts: string } {
        return { defs: this.defs.join(''), texts: this.texts.join('') };
    }
}

/** Total change of direction along a line, in radians. */
function turning(points: readonly Pt[]): number {
    let sum = 0;
    for (let i = 2; i < points.length; i++) {
        const a = Math.atan2(points[i - 1]!.y - points[i - 2]!.y, points[i - 1]!.x - points[i - 2]!.x);
        const b = Math.atan2(points[i]!.y - points[i - 1]!.y, points[i]!.x - points[i - 1]!.x);
        let d = Math.abs(b - a);
        if (d > Math.PI) d = 2 * Math.PI - d;
        sum += d;
    }
    return sum;
}

function pointAt(points: readonly Pt[], distance: number): Pt {
    let left = distance;
    for (let i = 1; i < points.length; i++) {
        const a = points[i - 1]!;
        const b = points[i]!;
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        if (left <= len || i === points.length - 1) {
            const t = len === 0 ? 0 : Math.min(1, left / len);
            return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
        }
        left -= len;
    }
    return points[points.length - 1]!;
}

/** The part of a line between two distances from its start. */
function subLine(points: readonly Pt[], from: number, to: number): Pt[] {
    const out: Pt[] = [pointAt(points, from)];
    let walked = 0;
    for (let i = 1; i < points.length; i++) {
        walked += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y);
        if (walked > from && walked < to) out.push(points[i]!);
    }
    out.push(pointAt(points, to));
    return out;
}
