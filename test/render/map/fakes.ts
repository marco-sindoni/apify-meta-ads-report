/** Fake map dependencies (spec 014): the real OpenFreeMap tiles saved in test/fixtures/map-tiles, no network. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { OPENFREEMAP_TILEJSON_URL } from '../../../src/render/map/openfreemap.js';
import type { MapConfig, MapDeps } from '../../../src/render/types.js';

export const TILES_DIR = 'test/fixtures/map-tiles';
export const ENABLED_CONFIG: MapConfig = { enabled: true };

/** TileJSON of the saved tiles. */
export const TILEJSON = readFileSync(join(TILES_DIR, 'milano', 'tilejson.json'));
const TEMPLATE = (JSON.parse(TILEJSON.toString('utf8')) as { tiles: string[] }).tiles[0]!;
const PREFIX = TEMPLATE.slice(0, TEMPLATE.indexOf('{z}'));

/** Saved tile `z-x-y` from either fixture, or undefined. */
export function savedTile(z: number, x: number, y: number): Uint8Array | undefined {
    for (const fixture of readdirSync(TILES_DIR)) {
        const path = join(TILES_DIR, fixture, `${z}-${x}-${y}.pbf.gz`);
        if (existsSync(path)) return new Uint8Array(gunzipSync(readFileSync(path)));
    }
    return undefined;
}

export const tilePath = (url: string): [number, number, number] | undefined => {
    if (!url.startsWith(PREFIX)) return undefined;
    const m = /^(\d+)\/(\d+)\/(\d+)\.pbf$/.exec(url.slice(PREFIX.length));
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : undefined;
};

export interface FakeMapDeps extends MapDeps {
    /** Every URL requested, in order. */
    requests: string[];
    /** Tiles requested that are not saved (answered with an empty tile). */
    missing: string[];
}

/**
 * Serves the saved TileJSON and tiles. A tile that is not saved is answered with an empty tile (valid, no layers),
 * so tests about other things keep a real background; `missing` lists them.
 */
export function fakeMapDeps(overrides: Partial<MapDeps> = {}): FakeMapDeps {
    const requests: string[] = [];
    const missing: string[] = [];
    return {
        config: ENABLED_CONFIG,
        fetch: (url) => {
            requests.push(url);
            if (url === OPENFREEMAP_TILEJSON_URL) return Promise.resolve(new Uint8Array(TILEJSON));
            const zxy = tilePath(url);
            if (!zxy) return Promise.reject(new Error('HTTP 404'));
            const tile = savedTile(...zxy);
            if (!tile) missing.push(zxy.join('-'));
            return Promise.resolve(tile ?? new Uint8Array(0));
        },
        requests,
        missing,
        ...overrides,
    };
}
