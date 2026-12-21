/** Background of the report maps (spec 014 contracts/basemap.md): OpenFreeMap tiles drawn into one SVG. */
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import type { ResultStore } from '../../modules/store.js';
import { unwrapUntrusted } from '../embed.js';
import type { Basemap, BasemapNeutralReason, MapConfig, MapDeps, PreparedProgram } from '../types.js';
import { drawBasemap, type DecodedTile } from './draw.js';
import { DEFAULT_LIMITS, downloadTiles, httpFetcher, OPENFREEMAP_MAX_ZOOM } from './openfreemap.js';
import { DETAILS, MAX_SVG_BYTES } from './style.js';
import { mapPoints, planFrame, planTiles, sourceTiles } from './tiles.js';

const neutral = (reason: BasemapNeutralReason): Basemap => ({ kind: 'neutral', reason });

/** Real dependencies for the actor; `undefined` when the operator turned the background off. */
export function createMapDeps(config: MapConfig, version: string): MapDeps | undefined {
    if (!config.enabled) return undefined;
    return { config, fetch: httpFetcher(version) };
}

/** One background for all the maps of the document, from the union of their points. Never throws. */
export async function prepareBasemap(
    maps: PreparedProgram['maps'],
    store: ResultStore,
    deps: MapDeps | undefined,
): Promise<Basemap | undefined> {
    if (maps.length === 0) return undefined;
    if (!deps || !deps.config.enabled) return neutral('disabled');

    const keys = [...new Set(maps.map((m) => m.dataKey))].sort();
    const rows = keys.flatMap((key) => {
        const value = store.has(key) ? unwrapUntrusted(store.get(key)) : [];
        return Array.isArray(value) ? value : [];
    });
    const planned = planTiles(mapPoints(rows));
    if (!planned.ok) return neutral(planned.reason);
    const frame = planFrame(planned.plan);
    const { zoom, tiles } = sourceTiles(frame, OPENFREEMAP_MAX_ZOOM);

    let decoded: DecodedTile[];
    try {
        const downloaded = await downloadTiles(zoom, tiles, deps.fetch, deps.limits ?? DEFAULT_LIMITS);
        decoded = downloaded.tiles.map((t) => ({
            z: t.z,
            x: t.x,
            y: t.y,
            tile: new VectorTile(new PbfReader(t.bytes)),
        }));
        // Reading every layer once here turns a corrupt tile into the neutral background, not a broken drawing.
        for (const d of decoded)
            for (const layer of Object.values(d.tile.layers))
                for (let i = 0; i < layer.length; i++) layer.feature(i).loadGeometry();
    } catch {
        return neutral('provider-error');
    }

    const cap = deps.maxSvgBytes ?? MAX_SVG_BYTES;
    try {
        for (const detail of DETAILS) {
            const drawing = drawBasemap(decoded, frame, detail);
            if (drawing.bytes <= cap) {
                return {
                    kind: 'tiles',
                    zoom: frame.zoom,
                    origin: frame.origin,
                    width: frame.width,
                    height: frame.height,
                    image: `data:image/svg+xml;base64,${Buffer.from(drawing.svg).toString('base64')}`,
                };
            }
        }
    } catch {
        return neutral('provider-error');
    }
    return neutral('too-heavy');
}
