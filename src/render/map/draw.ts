/**
 * Vector tiles → one SVG drawing of the map frame (spec 014 FR-001–FR-003, research R4–R6). Pure and deterministic:
 * the same tiles and frame give the same drawing. Names are untrusted and always escaped (labels.ts).
 */
import type { VectorTile, VectorTileFeature } from '@mapbox/vector-tile';
import { clipLine, clipRing, num, pathData, ringArea, simplify, type Pt, type Rect } from './geometry.js';
import { cleanName, LabelPlacer } from './labels.js';
import { TILE_SIZE } from './projection.js';
import {
    COLORS,
    FONT_FAMILY,
    frameScale,
    GREEN_CLASSES,
    GREEN_FINE_DETAIL_SUBCLASSES,
    MINOR_LABEL_MIN_ZOOM,
    PLACES,
    RAIL_MAX_DETAIL,
    ROAD_LABEL_SIZE,
    roadWidth,
    ROADS,
    WATER_LABEL_SIZE,
    WATERWAYS,
    WOOD_CLASSES,
    type Detail,
} from './style.js';
import type { MapFrame } from './tiles.js';

export interface DecodedTile {
    z: number;
    x: number;
    y: number;
    tile: VectorTile;
}

export interface BasemapDrawing {
    svg: string;
    bytes: number;
    detail: Detail;
}

type Kind = 'polygon' | 'line' | 'point';
const KIND: Record<number, Kind | undefined> = { 1: 'point', 2: 'line', 3: 'polygon' };

interface Feature {
    kind: Kind;
    props: Record<string, unknown>;
    /** Geometry in frame pixels. */
    parts: Pt[][];
}

/** Every feature of a layer across the tiles, in frame pixels. */
function features(tiles: readonly DecodedTile[], layerName: string, frame: MapFrame): Feature[] {
    const out: Feature[] = [];
    for (const { z, x, y, tile } of tiles) {
        const layer = tile.layers[layerName];
        if (!layer) continue;
        const size = TILE_SIZE * 2 ** (frame.zoom - z);
        const k = size / layer.extent;
        const ox = x * size - frame.origin.x;
        const oy = y * size - frame.origin.y;
        for (let i = 0; i < layer.length; i++) {
            const f: VectorTileFeature = layer.feature(i);
            const kind = KIND[f.type];
            if (!kind) continue;
            const parts = f.loadGeometry().map((ring) => ring.map((p) => ({ x: ox + p.x * k, y: oy + p.y * k })));
            out.push({ kind, props: f.properties as Record<string, unknown>, parts });
        }
    }
    return out;
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

class PathGroup {
    private readonly d: string[] = [];
    add(data: string) {
        if (data) this.d.push(data);
    }
    get empty() {
        return this.d.length === 0;
    }
    toString() {
        return this.d.join('');
    }
}

/** Draws the frame at a level of detail (1 = everything, 3 = only the main features). */
export function drawBasemap(tiles: readonly DecodedTile[], frame: MapFrame, detail: Detail): BasemapDrawing {
    const scale = frameScale(frame.width);
    const tolerance = 0.4 * scale;
    const minArea = [0, 4, 16, 64][detail]! * scale * scale;
    const view: Rect = { minX: 0, minY: 0, maxX: frame.width, maxY: frame.height };
    const lineClip: Rect = {
        minX: -8 * scale,
        minY: -8 * scale,
        maxX: frame.width + 8 * scale,
        maxY: frame.height + 8 * scale,
    };
    const fillClip: Rect = { minX: -2, minY: -2, maxX: frame.width + 2, maxY: frame.height + 2 };

    const fill = (f: Feature, group: PathGroup) => {
        for (const ring of f.parts) {
            const clipped = clipRing(simplify(ring, tolerance), fillClip);
            if (clipped.length < 3 || ringArea(clipped) < minArea) continue;
            group.add(pathData(clipped, true));
        }
    };
    const stroke = (f: Feature, group: PathGroup) => {
        for (const part of f.parts)
            for (const piece of clipLine(part, lineClip)) group.add(pathData(simplify(piece, tolerance), false));
    };

    // Areas
    const green = new PathGroup();
    const wood = new PathGroup();
    for (const f of features(tiles, 'landcover', frame)) {
        if (f.kind !== 'polygon') continue;
        const cls = str(f.props.class);
        if (!GREEN_CLASSES.has(cls)) continue;
        if (detail > 1 && GREEN_FINE_DETAIL_SUBCLASSES.has(str(f.props.subclass))) continue;
        fill(f, WOOD_CLASSES.has(cls) ? wood : green);
    }
    for (const f of features(tiles, 'park', frame)) if (f.kind === 'polygon') fill(f, green);
    const water = new PathGroup();
    for (const f of features(tiles, 'water', frame)) {
        if (f.kind !== 'polygon' || f.props.brunnel === 'tunnel') continue;
        if (detail > 1 && f.props.class === 'swimming_pool') continue;
        fill(f, water);
    }

    // Lines
    const waterways = new Map<string, PathGroup>();
    for (const f of features(tiles, 'waterway', frame)) {
        const style = WATERWAYS[str(f.props.class)];
        if (f.kind !== 'line' || !style || detail > style.maxDetail || f.props.brunnel === 'tunnel') continue;
        const key = str(f.props.class);
        if (!waterways.has(key)) waterways.set(key, new PathGroup());
        stroke(f, waterways.get(key)!);
    }
    const rail = new PathGroup();
    const roads = new Map<string, PathGroup>();
    for (const f of features(tiles, 'transportation', frame)) {
        if (f.kind !== 'line' || f.props.brunnel === 'tunnel') continue;
        const cls = str(f.props.class);
        if (cls === 'rail') {
            if (detail <= RAIL_MAX_DETAIL && f.props.subclass === 'rail' && f.props.service === undefined)
                stroke(f, rail);
            continue;
        }
        const style = ROADS[cls];
        if (!style || detail > style.maxDetail || f.props.ramp === 1) continue;
        if (!roads.has(cls)) roads.set(cls, new PathGroup());
        stroke(f, roads.get(cls)!);
    }

    // Labels: places, then roads (main first), then water.
    const labels = new LabelPlacer(view, scale);
    const places = features(tiles, 'place', frame)
        .filter(
            (f) => f.kind === 'point' && PLACES[str(f.props.class)] && detail <= PLACES[str(f.props.class)]!.maxDetail,
        )
        .sort(
            (a, b) =>
                PLACES[str(a.props.class)]!.order - PLACES[str(b.props.class)]!.order ||
                Number(a.props.rank ?? 99) - Number(b.props.rank ?? 99) ||
                str(a.props.name).localeCompare(str(b.props.name)),
        );
    for (const f of places) {
        const name = cleanName(f.props.name);
        const at = f.parts[0]?.[0];
        const style = PLACES[str(f.props.class)]!;
        if (name && at) labels.point(name, at, style.size, `p-${str(f.props.class)}`, style.caps);
    }
    const roadNames = features(tiles, 'transportation_name', frame)
        .filter((f) => {
            const style = ROADS[str(f.props.class)];
            if (f.kind !== 'line' || !style || style.labelMaxDetail === 0 || detail > style.labelMaxDetail)
                return false;
            if (f.props.brunnel === 'tunnel') return false;
            return f.props.class !== 'minor' || frame.zoom >= MINOR_LABEL_MIN_ZOOM;
        })
        .sort((a, b) => ROADS[str(b.props.class)]!.rank - ROADS[str(a.props.class)]!.rank);
    for (const f of roadNames) {
        const name = cleanName(f.props.name);
        if (!name) continue;
        for (const part of f.parts)
            for (const piece of clipLine(part, view))
                labels.line(name, simplify(piece, tolerance), ROAD_LABEL_SIZE, 'r');
    }
    for (const f of features(tiles, 'water_name', frame)) {
        const name = cleanName(f.props.name);
        const at = f.parts[0]?.[0];
        if (f.kind === 'point' && name && at) labels.point(name, at, WATER_LABEL_SIZE, 'w');
    }

    // Assembly
    const px = (n: number) => num(n * scale);
    const placeCss = Object.entries(PLACES)
        .map(([cls, s]) => `.p-${cls}{font-size:${px(s.size)}px${s.caps ? ';letter-spacing:.08em' : ''}}`)
        .join('');
    const css =
        `text{font-family:${FONT_FAMILY};fill:${COLORS.label};paint-order:stroke;stroke:${COLORS.halo};` +
        `stroke-width:${px(3)}px;stroke-linejoin:round;text-anchor:middle;dominant-baseline:central}` +
        `${placeCss}.r{font-size:${px(ROAD_LABEL_SIZE)}px;dominant-baseline:auto}` +
        `.w{font-size:${px(WATER_LABEL_SIZE)}px;font-style:italic;fill:${COLORS.waterLabel}}`;
    const parts: string[] = [
        `<svg xmlns="http://www.w3.org/2000/svg" width="${frame.width}" height="${frame.height}" viewBox="0 0 ${frame.width} ${frame.height}">`,
        `<style>${css}</style>`,
        `<rect width="${frame.width}" height="${frame.height}" fill="${COLORS.land}"/>`,
    ];
    const area = (group: PathGroup, color: string) => {
        if (!group.empty) parts.push(`<path fill="${color}" d="${group}"/>`);
    };
    const line = (group: PathGroup | undefined, color: string, width: number) => {
        if (group && !group.empty)
            parts.push(
                `<path fill="none" stroke="${color}" stroke-width="${num(width)}" stroke-linecap="round" stroke-linejoin="round" d="${group}"/>`,
            );
    };
    area(green, COLORS.green);
    area(wood, COLORS.wood);
    area(water, COLORS.water);
    for (const [cls, group] of [...waterways].sort(([a], [b]) => a.localeCompare(b)))
        line(group, COLORS.waterway, roadWidth(WATERWAYS[cls]!.width, frame.zoom) * scale);
    line(rail, COLORS.rail, roadWidth(1, frame.zoom) * scale);
    const ordered = Object.entries(ROADS).sort(([, a], [, b]) => a.rank - b.rank);
    for (const [cls, style] of ordered) {
        if (!style.casing) continue;
        const w = roadWidth(style.width, frame.zoom) * scale;
        line(roads.get(cls), cls === 'minor' ? COLORS.minorCasing : COLORS.casing, w + Math.max(1, 1.4 * scale));
    }
    for (const [cls, style] of ordered)
        line(
            roads.get(cls),
            cls === 'minor' || cls === 'service' ? COLORS.minor : COLORS.road,
            roadWidth(style.width, frame.zoom) * scale,
        );
    const { defs, texts } = labels.svg();
    if (defs) parts.push(`<defs>${defs}</defs>`);
    parts.push(texts, '</svg>');
    const svg = parts.join('');
    return { svg, bytes: Buffer.byteLength(svg), detail };
}
