/**
 * Real OpenFreeMap tiles for the tests and the previews (spec 014, task T002). Downloads the TileJSON and the vector
 * tiles under the maps of the two real fixtures into test/fixtures/map-tiles/<fixture>/. Tests never use the network.
 *
 *   npx tsx scripts/fetch-map-fixtures.ts --dry-run                      # list the tiles
 *   npx tsx scripts/fetch-map-fixtures.ts                                # download from this machine
 *   NODE_USE_ENV_PROXY=1 npx tsx scripts/fetch-map-fixtures.ts --on-apify --confirm-paid-run
 *
 * `--on-apify` is for environments that cannot reach tiles.openfreemap.org: it creates a temporary private actor that
 * downloads the same tiles (4 parallel requests, the actor's User-Agent) into its key-value store, reads them back
 * through the Apify API and deletes the actor. PAID, under $0.01; run only with Marco's ok. Needs APIFY_TOKEN.
 *
 * Tiles are saved gzipped and without the layers the map never draws (POI, house numbers, buildings, ...), to keep
 * the repository small: the layers that are kept are byte-for-byte the downloaded ones. `--retrim` reapplies this to
 * the saved files without downloading.
 *
 * Areas: every place of each fixture, and a central subset (Milan around the Duomo, Midtown Manhattan), so tests
 * and previews have tiles both at the city zoom and at the zoom-14 detail.
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { ApifyClient } from 'apify-client';
import { PbfReader } from 'pbf';
import { validateAndNormalize } from '../src/data/index.js';
import {
    OPENFREEMAP_MAX_ZOOM,
    OPENFREEMAP_TILEJSON_URL,
    readTileSource,
    REQUEST_CONCURRENCY,
    tileUrl,
    userAgent,
} from '../src/render/map/openfreemap.js';
import type { Point } from '../src/render/map/projection.js';
import { planFrame, planTiles, sourceTiles } from '../src/render/map/tiles.js';
import milanoRows from '../test/fixtures/milano-ristoranti-farmacie.json' with { type: 'json' };
import newYorkRows from '../test/fixtures/new-york-restaurants.json' with { type: 'json' };

const OUT = 'test/fixtures/map-tiles';
const VERSION = 'fixtures';
const ACTOR_NAME = 'gmaps-report-map-fixtures';

const near = (center: Point, km: number) => (p: Point) =>
    Math.abs(p.lat - center.lat) * 111 < km &&
    Math.abs(p.lng - center.lng) * 111 * Math.cos((p.lat * Math.PI) / 180) < km;

function points(rows: unknown[]): Point[] {
    const accepted = validateAndNormalize(rows);
    if (accepted.status !== 'accepted') throw new Error('Fixture does not validate.');
    return accepted.places.map((p) => ({ lat: p.location.lat, lng: p.location.lng }));
}

/** Tile keys `z-x-y` per fixture. */
export function fixtureTiles(): Record<'milano' | 'newyork', string[]> {
    const areas = {
        milano: [points(milanoRows as unknown[]), (all: Point[]) => all.filter(near({ lat: 45.4642, lng: 9.19 }, 1.2))],
        newyork: [
            points(newYorkRows as unknown[]),
            (all: Point[]) => all.filter(near({ lat: 40.754, lng: -73.984 }, 1.5)),
        ],
    } as const;
    const out = {} as Record<'milano' | 'newyork', string[]>;
    for (const [name, [all, subset]] of Object.entries(areas) as [keyof typeof areas, (typeof areas)['milano']][]) {
        const keys = new Set<string>();
        for (const set of [all, subset(all)]) {
            const planned = planTiles(set);
            if (!planned.ok) throw new Error(`${name}: ${planned.reason}`);
            const { zoom, tiles } = sourceTiles(planFrame(planned.plan), OPENFREEMAP_MAX_ZOOM);
            // One more column on each side: the zone grid of spec 007 can reach a little past the places.
            const xs = tiles.map((t) => t.x);
            const ys = [...new Set(tiles.map((t) => t.y))];
            for (const t of tiles) keys.add(`${zoom}-${t.x}-${t.y}`);
            for (const y of ys) for (const x of [Math.min(...xs) - 1, Math.max(...xs) + 1]) keys.add(`${zoom}-${x}-${y}`);
        }
        out[name] = [...keys].sort();
    }
    return out;
}

/** Source of the temporary actor: TileJSON plus the listed tiles, 4 at a time, into the key-value store. */
const MAIN_JS = `
import { Actor } from 'apify';
await Actor.init();
const { tilejsonUrl, userAgent, concurrency, tiles } = await Actor.getInput();
const headers = { 'user-agent': userAgent };
const get = async (url) => {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + url);
    return Buffer.from(await res.arrayBuffer());
};
const tilejson = await get(tilejsonUrl);
await Actor.setValue('tilejson', JSON.parse(tilejson.toString('utf8')));
const template = JSON.parse(tilejson.toString('utf8')).tiles[0];
const queue = [...tiles];
await Promise.all(Array.from({ length: concurrency }, async () => {
    while (queue.length) {
        const { key, z, x, y } = queue.shift();
        const url = template.replace('{z}', z).replace('{x}', x).replace('{y}', y);
        await Actor.setValue(key, await get(url), { contentType: 'application/octet-stream' });
    }
}));
await Actor.exit();
`;
const PACKAGE_JSON = JSON.stringify({
    name: ACTOR_NAME,
    version: '0.0.1',
    type: 'module',
    dependencies: { apify: '^3.4.0' },
});
const DOCKERFILE =
    'FROM apify/actor-node:22\nCOPY package.json ./\nRUN npm install --omit=dev --no-audit --no-fund\nCOPY . ./\nCMD ["node", "main.js"]\n';

const tileList = (all: Record<string, string[]>) =>
    Object.entries(all).flatMap(([fixture, keys]) =>
        keys.map((k) => {
            const [z, x, y] = k.split('-').map(Number) as [number, number, number];
            return { fixture, key: `${fixture}_${k}`, z, x, y, file: `${k}.pbf` };
        }),
    );

async function onApify(all: Record<string, string[]>): Promise<Map<string, Buffer | object>> {
    const token = process.env.APIFY_TOKEN;
    if (!token) throw new Error('Set APIFY_TOKEN.');
    const client = new ApifyClient({ token });
    const existing = (await client.actors().list({ my: true })).items.find((a) => a.name === ACTOR_NAME);
    if (existing) await client.actor(existing.id).delete();
    const actor = await client.actors().create({
        name: ACTOR_NAME,
        isPublic: false,
        versions: [
            {
                versionNumber: '0.0',
                sourceType: 'SOURCE_FILES',
                buildTag: 'latest',
                sourceFiles: [
                    { name: 'package.json', format: 'TEXT', content: PACKAGE_JSON },
                    { name: 'main.js', format: 'TEXT', content: MAIN_JS },
                    { name: 'Dockerfile', format: 'TEXT', content: DOCKERFILE },
                ],
            },
        ],
    } as never);
    try {
        console.log('Building the temporary actor…');
        const build = await client.actor(actor.id).build('0.0', { waitForFinish: 300 });
        const finished = await client.build(build.id).waitForFinish({ waitSecs: 300 });
        if (finished.status !== 'SUCCEEDED') throw new Error(`Build ${finished.status}`);
        console.log('Downloading the tiles on Apify…');
        const run = await client.actor(actor.id).call(
            {
                tilejsonUrl: OPENFREEMAP_TILEJSON_URL,
                userAgent: userAgent(VERSION),
                concurrency: REQUEST_CONCURRENCY,
                tiles: tileList(all).map(({ key, z, x, y }) => ({ key, z, x, y })),
            },
            { memory: 256, runTimeoutSecs: 300, log: null },
        );
        const full = await client.run(run.id).get();
        console.log(`Run ${run.id}: ${full?.status}, cost $${full?.usageTotalUsd ?? '?'}`);
        if (full?.status !== 'SUCCEEDED') throw new Error(`Run ${full?.status}`);
        const store = client.keyValueStore(run.defaultKeyValueStoreId);
        const result = new Map<string, Buffer | object>();
        result.set('tilejson', (await store.getRecord('tilejson'))!.value as object);
        for (const t of tileList(all)) {
            const record = await store.getRecord(t.key, { buffer: true });
            if (!record) throw new Error(`Missing ${t.key}`);
            result.set(t.key, record.value as Buffer);
        }
        return result;
    } finally {
        await client.actor(actor.id).delete();
        console.log('Temporary actor deleted.');
    }
}

async function locally(all: Record<string, string[]>): Promise<Map<string, Buffer | object>> {
    const headers = { 'user-agent': userAgent(VERSION) };
    const get = async (url: string) => {
        const res = await fetch(url, { headers });
        if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
        return Buffer.from(await res.arrayBuffer());
    };
    const result = new Map<string, Buffer | object>();
    const tilejson = await get(OPENFREEMAP_TILEJSON_URL);
    const source = readTileSource(tilejson);
    if (!source) throw new Error('Unexpected TileJSON');
    result.set('tilejson', JSON.parse(tilejson.toString('utf8')) as object);
    const queue = tileList(all);
    await Promise.all(
        Array.from({ length: REQUEST_CONCURRENCY }, async () => {
            for (let t = queue.shift(); t; t = queue.shift())
                result.set(t.key, await get(tileUrl(source, t.z, t.x, t.y)));
        }),
    );
    return result;
}

/** Layers drawn by src/render/map/draw.ts; every other layer is dropped from the saved tiles. */
const KEEP_LAYERS = new Set([
    'water',
    'waterway',
    'landcover',
    'park',
    'transportation',
    'transportation_name',
    'place',
    'water_name',
]);

const varint = (n: number): number[] => {
    const out: number[] = [];
    while (n > 127) {
        out.push((n & 127) | 128);
        n = Math.floor(n / 128);
    }
    out.push(n);
    return out;
};

/** Copies the kept layers (field 3 of the tile message) verbatim. */
export function trimTile(bytes: Uint8Array): Buffer {
    const parts: Buffer[] = [];
    const tile = new PbfReader(bytes);
    while (tile.pos < tile.length) {
        const tag = tile.readVarint();
        if (tag >> 3 !== 3 || (tag & 7) !== 2) throw new Error('Unexpected field in tile');
        const end = tile.readVarint() + tile.pos;
        const layerBytes = bytes.subarray(tile.pos, end);
        const layer = new PbfReader(layerBytes);
        let name = '';
        while (layer.pos < layer.length) {
            const t = layer.readVarint();
            if (t >> 3 === 1 && (t & 7) === 2) {
                name = layer.readString();
                break;
            }
            layer.skip(t);
        }
        if (KEEP_LAYERS.has(name))
            parts.push(Buffer.from([0x1a, ...varint(layerBytes.length)]), Buffer.from(layerBytes));
        tile.pos = end;
    }
    return Buffer.concat(parts);
}

function retrim(): number {
    for (const fixture of readdirSync(OUT)) {
        for (const file of readdirSync(join(OUT, fixture)).filter((f) => f.endsWith('.pbf.gz'))) {
            const path = join(OUT, fixture, file);
            writeFileSync(path, gzipSync(trimTile(gunzipSync(readFileSync(path))), { level: 9 }));
        }
    }
    return 0;
}

async function main(argv: string[]): Promise<number> {
    if (argv.includes('--retrim')) return retrim();
    const all = fixtureTiles();
    for (const [name, keys] of Object.entries(all)) console.log(`${name}: ${keys.length} tiles ${keys.join(' ')}`);
    if (argv.includes('--dry-run')) return 0;
    if (argv.includes('--on-apify') && !argv.includes('--confirm-paid-run')) {
        console.error('--on-apify runs a temporary actor on the Apify platform (under $0.01). Add --confirm-paid-run.');
        return 2;
    }
    const files = argv.includes('--on-apify') ? await onApify(all) : await locally(all);
    const tilejson = files.get('tilejson') as object;
    if (!readTileSource(Buffer.from(JSON.stringify(tilejson)))) throw new Error('Unexpected TileJSON');
    rmSync(OUT, { recursive: true, force: true });
    let bytes = 0;
    for (const name of Object.keys(all)) {
        mkdirSync(join(OUT, name), { recursive: true });
        const { tilejson: v, tiles, maxzoom, attribution } = tilejson as Record<string, unknown>;
        const kept = { tilejson: v, tiles, maxzoom, attribution };
        writeFileSync(join(OUT, name, 'tilejson.json'), `${JSON.stringify(kept, null, 2)}\n`);
    }
    for (const t of tileList(all)) {
        const data = gzipSync(trimTile(files.get(t.key) as Buffer), { level: 9 });
        bytes += data.length;
        writeFileSync(join(OUT, t.fixture, `${t.file}.gz`), data);
    }
    console.log(`Wrote ${tileList(all).length} tiles, ${(bytes / 1e6).toFixed(2)} MB, to ${OUT}.`);
    return 0;
}

process.exitCode = await main(process.argv.slice(2));
