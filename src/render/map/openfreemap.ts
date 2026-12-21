/**
 * OpenFreeMap vector tiles (spec 014, research R1, R3, R8). Only zoom and tile numbers leave the run: never place
 * data. Each run is a small offline download within the OpenFreeMap terms: at most MAP_MAX_TILES tiles, at most
 * 4 parallel requests, a User-Agent that names the app.
 */

export const OPENFREEMAP_TILEJSON_URL = 'https://tiles.openfreemap.org/planet';
/** OpenMapTiles has no data above zoom 14: larger zooms reuse the zoom-14 tiles. */
export const OPENFREEMAP_MAX_ZOOM = 14;
export const REQUEST_CONCURRENCY = 4;
export const REQUEST_TIMEOUT_MS = 10_000;
export const TOTAL_TIMEOUT_MS = 20_000;
export const MAX_TILE_BYTES = 3_000_000;
export const MAX_TOTAL_BYTES = 24_000_000;
const MAX_TILEJSON_BYTES = 100_000;

/** Fetches one URL as bytes. Errors must not carry anything but the reason (tests check). */
export type FetchBytes = (url: string, signal: AbortSignal) => Promise<Uint8Array>;

export const userAgent = (version: string): string => `gmaps-market-report/${version} (Apify Actor)`;

/** A versioned tile URL template, so every tile of a report comes from the same data release. */
export interface TileSource {
    version: string;
    urlTemplate: string;
}

const TEMPLATE = /^https:\/\/tiles\.openfreemap\.org\/planet\/([A-Za-z0-9_.-]{1,64})\/\{z\}\/\{x\}\/\{y\}\.pbf$/;

/** Reads the TileJSON answer; anything but the expected host and shape is refused (the answer is untrusted). */
export function readTileSource(bytes: Uint8Array): TileSource | undefined {
    if (bytes.length > MAX_TILEJSON_BYTES) return undefined;
    let json: unknown;
    try {
        json = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
        return undefined;
    }
    const tiles = (json as { tiles?: unknown })?.tiles;
    if (!Array.isArray(tiles) || typeof tiles[0] !== 'string') return undefined;
    const match = TEMPLATE.exec(tiles[0]);
    if (!match || match[1] === '..' || match[1] === '.') return undefined;
    return { version: match[1]!, urlTemplate: tiles[0] };
}

export const tileUrl = (source: TileSource, z: number, x: number, y: number): string =>
    source.urlTemplate.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));

/** Real download with the app's User-Agent; errors keep only the HTTP status. */
export function httpFetcher(version: string, fetchImpl: typeof fetch = fetch): FetchBytes {
    const headers = { 'user-agent': userAgent(version), accept: 'application/x-protobuf, application/json' };
    return async (url, signal) => {
        let response: Response;
        try {
            response = await fetchImpl(url, { signal, headers, redirect: 'error' });
        } catch {
            throw new Error('request failed');
        }
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const declared = Number(response.headers.get('content-length') ?? 0);
        if (declared > MAX_TILE_BYTES) throw new Error('response too large');
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (bytes.length > MAX_TILE_BYTES) throw new Error('response too large');
        return bytes;
    };
}

export interface DownloadLimits {
    perRequestMs: number;
    totalMs: number;
}

export const DEFAULT_LIMITS: DownloadLimits = { perRequestMs: REQUEST_TIMEOUT_MS, totalMs: TOTAL_TIMEOUT_MS };

export interface DownloadedTile {
    z: number;
    x: number;
    y: number;
    bytes: Uint8Array;
}

/**
 * TileJSON, then every tile or none: one failure, an oversized answer or a timeout rejects the whole map.
 * Result sorted by (x, y).
 */
export async function downloadTiles(
    zoom: number,
    tiles: readonly { x: number; y: number }[],
    fetchBytes: FetchBytes,
    limits: DownloadLimits = DEFAULT_LIMITS,
): Promise<{ source: TileSource; tiles: DownloadedTile[] }> {
    const all = new AbortController();
    const totalTimer = setTimeout(() => all.abort(new Error('timeout')), limits.totalMs);
    const get = (url: string): Promise<Uint8Array> => {
        const signal = AbortSignal.any([all.signal, AbortSignal.timeout(limits.perRequestMs)]);
        return new Promise<Uint8Array>((resolve, reject) => {
            if (signal.aborted) return reject(new Error('timeout'));
            signal.addEventListener('abort', () => reject(new Error('timeout')), { once: true });
            fetchBytes(url, signal).then(resolve, reject);
        });
    };
    try {
        const source = readTileSource(await get(OPENFREEMAP_TILEJSON_URL));
        if (!source) throw new Error('unexpected TileJSON');
        const queue = [...tiles].sort((a, b) => a.x - b.x || a.y - b.y);
        const result = new Array<DownloadedTile>(queue.length);
        let next = 0;
        let total = 0;
        const worker = async () => {
            while (next < queue.length && !all.signal.aborted) {
                const i = next++;
                const { x, y } = queue[i]!;
                const bytes = await get(tileUrl(source, zoom, x, y));
                if (bytes.length > MAX_TILE_BYTES) throw new Error('tile too large');
                total += bytes.length;
                if (total > MAX_TOTAL_BYTES) throw new Error('tiles too large');
                result[i] = { z: zoom, x, y, bytes };
            }
        };
        await Promise.all(Array.from({ length: Math.min(REQUEST_CONCURRENCY, queue.length) }, worker));
        if (all.signal.aborted) throw new Error('timeout');
        return { source, tiles: result };
    } catch (error) {
        all.abort(error);
        throw error;
    } finally {
        clearTimeout(totalTimer);
    }
}
