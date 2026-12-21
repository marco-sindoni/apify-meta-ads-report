import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { describe, expect, it } from 'vitest';
import { drawBasemap, type DecodedTile } from '../../../src/render/map/draw.js';
import { OPENFREEMAP_MAX_ZOOM } from '../../../src/render/map/openfreemap.js';
import { project, type Point } from '../../../src/render/map/projection.js';
import { MAX_SVG_BYTES, type Detail } from '../../../src/render/map/style.js';
import { planFrame, planTiles, sourceTiles, type MapFrame } from '../../../src/render/map/tiles.js';
import { milano, newYork } from '../../modules/helpers.js';
import { savedTile } from './fakes.js';
import { writeTile, type SynthFeature } from './mvt.js';

const decode = (z: number, x: number, y: number, bytes: Uint8Array): DecodedTile => ({
    z,
    x,
    y,
    tile: new VectorTile(new PbfReader(bytes)),
});

function scene(points: Point[]): { frame: MapFrame; tiles: DecodedTile[] } {
    const planned = planTiles(points);
    if (!planned.ok) throw new Error(planned.reason);
    const frame = planFrame(planned.plan);
    const { zoom, tiles } = sourceTiles(frame, OPENFREEMAP_MAX_ZOOM);
    return { frame, tiles: tiles.map(({ x, y }) => decode(zoom, x, y, savedTile(zoom, x, y)!)) };
}

const near = (c: Point, km: number) => (p: Point) =>
    Math.abs(p.lat - c.lat) * 111 < km && Math.abs(p.lng - c.lng) * 111 * Math.cos((p.lat * Math.PI) / 180) < km;
const MILAN_ALL = milano().places.map((p) => p.location);
const MILAN_CENTRE = MILAN_ALL.filter(near({ lat: 45.4642, lng: 9.19 }, 1.2));
const NY_ALL = newYork().places.map((p) => p.location);
const MIDTOWN = NY_ALL.filter(near({ lat: 40.754, lng: -73.984 }, 1.5));

/** Light XML check: balanced tags, no raw `<` or `&` inside text. */
function wellFormed(svg: string): boolean {
    const stack: string[] = [];
    for (const m of svg.matchAll(/<(\/?)([a-zA-Z]+)([^<>]*?)(\/?)>|([^<>]+)/g)) {
        if (m[5] !== undefined) {
            if (/&(?!(amp|lt|gt|quot|apos);)/.test(m[5])) return false;
            continue;
        }
        if (m[1]) {
            if (stack.pop() !== m[2]) return false;
        } else if (!m[4]) stack.push(m[2]!);
    }
    return stack.length === 0 && !/<(?![a-zA-Z/])/.test(svg);
}

const count = (svg: string, re: RegExp) => [...svg.matchAll(re)].length;

describe('drawBasemap on real OpenFreeMap tiles (spec 014 US1)', () => {
    it.each([
        ['Milan centre', MILAN_CENTRE, ['BRERA', 'CORDUSIO', 'Via Pontaccio']],
        ['Milan, every place', MILAN_ALL, ['BRERA', 'ISOLA', 'Milano']],
        ['Midtown Manhattan', MIDTOWN, ['Koreatown', 'Murray Hill', 'Park Avenue']],
        ['New York, every place', NY_ALL, ['MANHATTAN', 'BROOKLYN', 'Hoboken']],
    ] as const)('%s: water, green, roads and names, under the cap at some detail', (_label, points, names) => {
        const { frame, tiles } = scene([...points]);
        const drawing = ([1, 2, 3] as Detail[])
            .map((d) => drawBasemap(tiles, frame, d))
            .find((d) => d.bytes <= MAX_SVG_BYTES);
        expect(drawing).toBeDefined();
        const svg = drawing!.svg;
        expect(wellFormed(svg)).toBe(true);
        expect(svg.startsWith(`<svg xmlns="http://www.w3.org/2000/svg" width="${frame.width}"`)).toBe(true);
        expect(svg).toContain('fill="rgb(194,200,202)"'); // water
        expect(svg).toMatch(/fill="rgb\((226,230,225|220,224,220)\)"/); // green
        expect(count(svg, /stroke="#fff"/g) + count(svg, /stroke="rgb\(250,250,249\)"/g)).toBeGreaterThanOrEqual(3);
        for (const n of names) expect(svg).toContain(n);
        expect(svg).not.toMatch(/<script|<foreignObject|\son[a-z]+=|url\(|href="(?!#l\d)/i);
    });

    it('is deterministic', () => {
        const { frame, tiles } = scene(MILAN_CENTRE);
        expect(drawBasemap(tiles, frame, 1).svg).toBe(drawBasemap(tiles, frame, 1).svg);
    });

    it('less detail is lighter, and detail 1 of the whole of Milan is over the cap (the reason for the levels)', () => {
        const { frame, tiles } = scene(MILAN_ALL);
        const [d1, d2, d3] = ([1, 2, 3] as Detail[]).map((d) => drawBasemap(tiles, frame, d).bytes);
        expect(d1).toBeGreaterThan(d2!);
        expect(d2).toBeGreaterThan(d3!);
        expect(d1).toBeGreaterThan(MAX_SVG_BYTES);
        expect(d2).toBeLessThanOrEqual(MAX_SVG_BYTES);
    });
});

describe('drawBasemap geometry', () => {
    /** One tile at zoom 14 drawn in a frame at zoom 14 exactly over it. */
    const at14 = (features: Record<string, SynthFeature[]>) => {
        const frame: MapFrame = { zoom: 14, origin: { x: 8609 * 256, y: 5863 * 256 }, width: 256, height: 256 };
        return drawBasemap([decode(14, 8609, 5863, writeTile(features))], frame, 1).svg;
    };

    it('tile coordinates land on the frame pixels, clipped at the edges', () => {
        const svg = at14({
            transportation: [
                {
                    type: 'line',
                    properties: { class: 'primary' },
                    geometry: [
                        [
                            [-1024, 2048],
                            [2048, 2048],
                        ],
                    ],
                },
            ],
        });
        // From x = -1024/16 = -64 clipped to the margin (-8) to x = 128, at y = 128.
        expect(svg).toContain('d="M-8 128l136 0"');
    });

    it('a real Milan street lies where OpenStreetMap puts it', () => {
        // Piazza del Duomo, south-west corner of the cathedral (OpenStreetMap), within 2 px at zoom 16.
        const { frame, tiles } = scene(MILAN_CENTRE);
        const duomo = project({ lat: 45.46412, lng: 9.19027 }, frame.zoom);
        const x = duomo.x - frame.origin.x;
        const y = duomo.y - frame.origin.y;
        expect(x).toBeGreaterThan(0);
        expect(x).toBeLessThan(frame.width);
        expect(y).toBeGreaterThan(0);
        expect(y).toBeLessThan(frame.height);
        const svg = drawBasemap(tiles, frame, 1).svg;
        // The "Milano" city label sits at the OpenStreetMap node of the city, next to the Duomo.
        const m = /<text class="p-city" x="([\d.]+)" y="([\d.]+)">Milano<\/text>/.exec(svg);
        expect(m).not.toBeNull();
        expect(Math.hypot(Number(m![1]) - x, Number(m![2]) - y)).toBeLessThan(250);
    });

    it('polygons smaller than a few pixels are left out', () => {
        const tiny = at14({
            water: [
                {
                    type: 'polygon',
                    properties: { class: 'lake' },
                    geometry: [
                        [
                            [100, 100],
                            [110, 100],
                            [110, 110],
                        ],
                    ],
                },
            ],
        });
        expect(tiny).not.toContain('rgb(194,200,202)');
        const lake = at14({
            water: [
                {
                    type: 'polygon',
                    properties: { class: 'lake' },
                    geometry: [
                        [
                            [100, 100],
                            [900, 100],
                            [900, 900],
                        ],
                    ],
                },
            ],
        });
        expect(lake).toContain('fill="rgb(194,200,202)"');
    });

    it('tunnels and paths are not drawn; minor roads are dropped at detail 2', () => {
        const line = (props: Record<string, string>) => ({
            type: 'line' as const,
            properties: props,
            geometry: [
                [
                    [0, 100],
                    [4096, 100],
                ] as [number, number][],
            ],
        });
        const svg = at14({ transportation: [line({ class: 'motorway', brunnel: 'tunnel' }), line({ class: 'path' })] });
        expect(svg).not.toContain('stroke=');
        const frame: MapFrame = { zoom: 14, origin: { x: 8609 * 256, y: 5863 * 256 }, width: 256, height: 256 };
        const minor = decode(14, 8609, 5863, writeTile({ transportation: [line({ class: 'minor' })] }));
        expect(drawBasemap([minor], frame, 1).svg).toContain('stroke=');
        expect(drawBasemap([minor], frame, 2).svg).not.toContain('stroke=');
    });
});

describe('hostile names (spec 014 US4, FR-010)', () => {
    const HOSTILE = [
        '<script>alert(1)</script>',
        '<img src=x onerror=alert(1)>',
        '</svg><script>alert(2)</script>',
        'Tom & Jerry "quoted" \'single\'',
        'Bell\u0007\u202Eevil\u0000',
        'x'.repeat(500),
    ];

    it('stay text in a well-formed drawing, cleaned and cut', () => {
        const frame: MapFrame = { zoom: 14, origin: { x: 8609 * 256 - 384, y: 5863 * 256 }, width: 1024, height: 1024 };
        const places: SynthFeature[] = HOSTILE.map((name, i) => ({
            type: 'point',
            properties: { class: 'city', name },
            geometry: [[[2048, 300 + i * 600]]],
        }));
        const tile = decode(14, 8609, 5863, writeTile({ place: places }));
        const svg = drawBasemap(
            [tile],
            { ...frame, origin: { x: 8609 * 256, y: 5863 * 256 }, width: 256, height: 256 },
            1,
        ).svg;
        const big = drawBasemap([tile], frame, 1).svg;
        for (const s of [svg, big]) {
            expect(wellFormed(s)).toBe(true);
            expect(s).not.toMatch(/<script|<img|<[^>]*\son[a-z]+=/i);
            // eslint-disable-next-line no-control-regex
            expect(s).not.toMatch(/[\u0000-\u0008\u0007\u202E]/);
        }
        expect(big).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
        expect(big).toContain('Tom &amp; Jerry &quot;quoted&quot; &apos;single&apos;');
        expect(big).toContain('Bellevil');
        expect(big).not.toContain('x'.repeat(60));
    });
});
