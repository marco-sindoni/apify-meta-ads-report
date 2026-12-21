import { describe, expect, it } from 'vitest';
import { createMapDeps, prepareBasemap } from '../../../src/render/map/basemap.js';
import { OPENFREEMAP_TILEJSON_URL } from '../../../src/render/map/openfreemap.js';
import { MAP_MAX_TILES } from '../../../src/render/map/tiles.js';
import type { ResultStore } from '../../../src/modules/store.js';
import type { Basemap } from '../../../src/render/types.js';
import { fakeMapDeps, savedTile, tilePath } from './fakes.js';
import { writeTile } from './mvt.js';

const MAPS = [{ statementId: 'map', dataKey: 'leads.all' }];

function storeWith(rows: unknown[], extra: Record<string, unknown[]> = {}): ResultStore {
    const data = new Map<string, unknown>([['leads.all', rows], ...Object.entries(extra)]);
    return { has: (k: string) => data.has(k), get: (k: string) => data.get(k) } as unknown as ResultStore;
}

/** Two places near the Duomo: a zoom-16 frame over the two saved zoom-14 tiles. */
const MILAN_ROWS = [
    { name: { untrusted: 'Trattoria <script>' }, lat: 45.4655, lng: 9.183 },
    { name: { untrusted: 'Farmacia' }, lat: 45.4685, lng: 9.192 },
    { name: { untrusted: 'Senza coordinate' }, lat: null, lng: null },
];

const neutralReason = (b: Basemap | undefined) => (b?.kind === 'neutral' ? b.reason : b?.kind);
const svgOf = (b: Basemap | undefined) =>
    b?.kind === 'tiles' ? Buffer.from(b.image.slice(b.image.indexOf(',') + 1), 'base64').toString('utf8') : '';

describe('prepareBasemap (spec 014 contracts/basemap.md)', () => {
    it('no map in the layout → nothing', async () => {
        expect(await prepareBasemap([], storeWith(MILAN_ROWS), fakeMapDeps())).toBeUndefined();
    });

    it('switch off or no deps → neutral "disabled", no request', async () => {
        const deps = fakeMapDeps({ config: { enabled: false } });
        expect(neutralReason(await prepareBasemap(MAPS, storeWith(MILAN_ROWS), deps))).toBe('disabled');
        expect(neutralReason(await prepareBasemap(MAPS, storeWith(MILAN_ROWS), undefined))).toBe('disabled');
        expect(deps.requests).toEqual([]);
        expect(createMapDeps({ enabled: false }, 'local')).toBeUndefined();
    });

    it('no valid point → "no-points"; points across the world → "area-too-large", no request', async () => {
        const deps = fakeMapDeps();
        expect(neutralReason(await prepareBasemap(MAPS, storeWith([{ lat: 0, lng: 0 }]), deps))).toBe('no-points');
        const world = [
            { lat: 45.46, lng: 9.19 },
            { lat: 40.71, lng: -74.0 },
        ];
        expect(neutralReason(await prepareBasemap(MAPS, storeWith(world), deps))).toBe('area-too-large');
        expect(deps.requests).toEqual([]);
    });

    it('success → one SVG drawing over the frame, TileJSON then the versioned tiles', async () => {
        const deps = fakeMapDeps();
        const basemap = await prepareBasemap(MAPS, storeWith(MILAN_ROWS), deps);
        expect(basemap?.kind).toBe('tiles');
        if (basemap?.kind !== 'tiles') return;
        expect(basemap.image).toMatch(/^data:image\/svg\+xml;base64,/);
        expect(basemap.zoom).toBe(16);
        expect(basemap.width % 256).toBe(0);
        expect(deps.missing).toEqual([]);
        expect(deps.requests[0]).toBe(OPENFREEMAP_TILEJSON_URL);
        const tiles = deps.requests.slice(1).map((u) => tilePath(u));
        expect(tiles.length).toBeGreaterThan(0);
        expect(tiles.length).toBeLessThanOrEqual(MAP_MAX_TILES);
        expect(tiles.every((t) => t?.[0] === 14)).toBe(true);
        const svg = svgOf(basemap);
        expect(svg).toContain('BRERA');
        expect(svg).not.toContain('Trattoria');
    });

    it('lead and zone maps in one report → one download and one background', async () => {
        const deps = fakeMapDeps();
        const zones = [{ south: 45.464, west: 9.185, north: 45.467, east: 9.19 }];
        const maps = [...MAPS, { statementId: 'zones', dataKey: 'density.zones' }];
        const basemap = await prepareBasemap(maps, storeWith(MILAN_ROWS, { 'density.zones': zones }), deps);
        expect(basemap?.kind).toBe('tiles');
        const urls = deps.requests.slice(1);
        expect(new Set(urls).size).toBe(urls.length);
    });

    it('a failing request → "provider-error"', async () => {
        let calls = 0;
        const base = fakeMapDeps();
        const deps = fakeMapDeps({
            fetch: (url, signal) => (++calls === 2 ? Promise.reject(new Error('HTTP 500')) : base.fetch(url, signal)),
        });
        expect(neutralReason(await prepareBasemap(MAPS, storeWith(MILAN_ROWS), deps))).toBe('provider-error');
    });

    it('a tile that cannot be read → "provider-error", never a drawing with holes', async () => {
        const base = fakeMapDeps();
        const deps = fakeMapDeps({
            fetch: (url, signal) =>
                url === OPENFREEMAP_TILEJSON_URL
                    ? base.fetch(url, signal)
                    : Promise.resolve(new TextEncoder().encode('<html>rate limited</html>')),
        });
        expect(neutralReason(await prepareBasemap(MAPS, storeWith(MILAN_ROWS), deps))).toBe('provider-error');
    });

    it('a request that never answers → "provider-error" after the timeout', async () => {
        const deps = fakeMapDeps({
            fetch: () => new Promise<Uint8Array>(() => undefined),
            limits: { perRequestMs: 50, totalMs: 200 },
        });
        const started = Date.now();
        expect(neutralReason(await prepareBasemap(MAPS, storeWith(MILAN_ROWS), deps))).toBe('provider-error');
        expect(Date.now() - started).toBeLessThan(2000);
    });

    it('a drawing over the cap uses less detail, and over the cap at every detail → "too-heavy"', async () => {
        const full = await prepareBasemap(MAPS, storeWith(MILAN_ROWS), fakeMapDeps());
        const fullBytes = svgOf(full).length;
        const reduced = await prepareBasemap(MAPS, storeWith(MILAN_ROWS), fakeMapDeps({ maxSvgBytes: fullBytes - 1 }));
        expect(reduced?.kind).toBe('tiles');
        expect(svgOf(reduced).length).toBeLessThan(fullBytes);
        const none = await prepareBasemap(MAPS, storeWith(MILAN_ROWS), fakeMapDeps({ maxSvgBytes: 100 }));
        expect(neutralReason(none)).toBe('too-heavy');
    });

    it('hostile names in the tiles stay text in a valid drawing (US4)', async () => {
        const hostile = writeTile({
            place: [
                {
                    type: 'point',
                    properties: { class: 'city', name: '<script>alert(1)</script>' },
                    geometry: [[[2048, 2048]]],
                },
            ],
        });
        const base = fakeMapDeps();
        const deps = fakeMapDeps({
            fetch: (url, signal) =>
                url === OPENFREEMAP_TILEJSON_URL ? base.fetch(url, signal) : Promise.resolve(hostile),
        });
        const svg = svgOf(await prepareBasemap(MAPS, storeWith(MILAN_ROWS), deps));
        expect(svg).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
        expect(svg).not.toContain('<script');
    });

    it('the saved fixture tiles are real tiles', () => {
        expect(savedTile(14, 8609, 5863)!.length).toBeGreaterThan(10_000);
    });
});
