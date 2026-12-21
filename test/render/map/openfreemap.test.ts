import { describe, expect, it } from 'vitest';
import {
    downloadTiles,
    httpFetcher,
    MAX_TILE_BYTES,
    OPENFREEMAP_TILEJSON_URL,
    readTileSource,
    REQUEST_CONCURRENCY,
    tileUrl,
    userAgent,
    type FetchBytes,
} from '../../../src/render/map/openfreemap.js';
import { TILEJSON } from './fakes.js';

const json = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
const TILES = [
    { x: 2, y: 1 },
    { x: 1, y: 2 },
    { x: 1, y: 1 },
];

describe('readTileSource (TileJSON is untrusted)', () => {
    it('accepts the saved TileJSON and keeps its version', () => {
        const source = readTileSource(new Uint8Array(TILEJSON));
        expect(source?.version).toMatch(/^\d{8}_\d{6}_pt$/);
        expect(tileUrl(source!, 14, 8609, 5863)).toBe(
            `https://tiles.openfreemap.org/planet/${source!.version}/14/8609/5863.pbf`,
        );
    });

    it.each([
        ['another host', 'https://evil.example/planet/v1/{z}/{x}/{y}.pbf'],
        ['http', 'http://tiles.openfreemap.org/planet/v1/{z}/{x}/{y}.pbf'],
        ['a path in the version', 'https://tiles.openfreemap.org/planet/a/b/{z}/{x}/{y}.pbf'],
        ['dot-dot version', 'https://tiles.openfreemap.org/planet/../{z}/{x}/{y}.pbf'],
        ['a query', 'https://tiles.openfreemap.org/planet/v1/{z}/{x}/{y}.pbf?key=1'],
        ['no placeholders', 'https://tiles.openfreemap.org/planet/v1/14/1/1.pbf'],
        ['a user in the host', 'https://tiles.openfreemap.org@evil.example/planet/v1/{z}/{x}/{y}.pbf'],
    ])('refuses %s', (_label, url) => {
        expect(readTileSource(json({ tiles: [url] }))).toBeUndefined();
    });

    it('refuses invalid JSON, a missing list and an oversized answer', () => {
        expect(readTileSource(new TextEncoder().encode('{'))).toBeUndefined();
        expect(readTileSource(json({}))).toBeUndefined();
        expect(readTileSource(new Uint8Array(200_000))).toBeUndefined();
    });
});

/** Fetch that serves the TileJSON and small tiles, recording concurrency. */
function counting(tile: (url: string) => Promise<Uint8Array> = () => Promise.resolve(new Uint8Array(10))) {
    let active = 0;
    let peak = 0;
    const urls: string[] = [];
    const fetchBytes: FetchBytes = async (url) => {
        urls.push(url);
        if (url === OPENFREEMAP_TILEJSON_URL) return new Uint8Array(TILEJSON);
        active++;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, 5));
        try {
            return await tile(url);
        } finally {
            active--;
        }
    };
    return { fetchBytes, urls, peak: () => peak };
}

describe('downloadTiles (spec 014 FR-008, FR-009, research R1, R8)', () => {
    it('TileJSON first, then every tile once, sorted, at most 4 at a time', async () => {
        const many = Array.from({ length: 12 }, (_, i) => ({ x: i, y: 0 }));
        const c = counting();
        const { tiles } = await downloadTiles(14, many, c.fetchBytes);
        expect(c.urls[0]).toBe(OPENFREEMAP_TILEJSON_URL);
        expect(c.urls).toHaveLength(13);
        expect(c.peak()).toBeLessThanOrEqual(REQUEST_CONCURRENCY);
        expect(tiles.map((t) => t.x)).toEqual(many.map((t) => t.x));
    });

    it('one failure, an unexpected TileJSON, an oversized tile or a timeout rejects the whole map', async () => {
        await expect(
            downloadTiles(
                14,
                TILES,
                counting((u) =>
                    u.endsWith('/2/1.pbf') ? Promise.reject(new Error('HTTP 404')) : Promise.resolve(new Uint8Array(1)),
                ).fetchBytes,
            ),
        ).rejects.toThrow();
        await expect(
            downloadTiles(14, TILES, () => Promise.resolve(json({ tiles: ['https://x.org/{z}/{x}/{y}'] }))),
        ).rejects.toThrow('unexpected TileJSON');
        await expect(
            downloadTiles(14, TILES, counting(() => Promise.resolve(new Uint8Array(MAX_TILE_BYTES + 1))).fetchBytes),
        ).rejects.toThrow();
        const slow = counting(() => new Promise<Uint8Array>(() => undefined));
        const started = Date.now();
        await expect(downloadTiles(14, TILES, slow.fetchBytes, { perRequestMs: 30, totalMs: 1000 })).rejects.toThrow(
            'timeout',
        );
        await expect(downloadTiles(14, TILES, slow.fetchBytes, { perRequestMs: 5000, totalMs: 60 })).rejects.toThrow(
            'timeout',
        );
        expect(Date.now() - started).toBeLessThan(2000);
    });
});

describe('httpFetcher', () => {
    it('sends the app User-Agent and nothing about the customer', async () => {
        let headers: Record<string, string> = {};
        const fake = ((_url: string, init: RequestInit) => {
            headers = init.headers as Record<string, string>;
            return Promise.resolve(new Response(new Uint8Array([1, 2, 3])));
        }) as unknown as typeof fetch;
        const bytes = await httpFetcher('0.1.40', fake)(
            'https://tiles.openfreemap.org/planet',
            new AbortController().signal,
        );
        expect([...bytes]).toEqual([1, 2, 3]);
        expect(headers).toEqual({
            'user-agent': userAgent('0.1.40'),
            accept: 'application/x-protobuf, application/json',
        });
        expect(userAgent('0.1.40')).toBe('gmaps-market-report/0.1.40 (Apify Actor)');
    });

    it('errors carry only the status, never the URL', async () => {
        const failing = (() => Promise.reject(new Error('https://tiles.openfreemap.org/secret'))) as typeof fetch;
        await expect(
            httpFetcher('1', failing)('https://tiles.openfreemap.org/x', new AbortController().signal),
        ).rejects.toThrow(/^request failed$/);
        const notFound = (() => Promise.resolve(new Response('no', { status: 404 }))) as typeof fetch;
        await expect(
            httpFetcher('1', notFound)('https://tiles.openfreemap.org/x', new AbortController().signal),
        ).rejects.toThrow(/^HTTP 404$/);
        const big = (() =>
            Promise.resolve(
                new Response('x', { headers: { 'content-length': String(MAX_TILE_BYTES + 1) } }),
            )) as typeof fetch;
        await expect(
            httpFetcher('1', big)('https://tiles.openfreemap.org/x', new AbortController().signal),
        ).rejects.toThrow('response too large');
    });
});
