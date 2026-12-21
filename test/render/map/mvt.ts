/** Writes small synthetic vector tiles (Mapbox Vector Tile 2.1) for tests: hostile names, chosen shapes. */
import { PbfWriter } from 'pbf';

export interface SynthFeature {
    type: 'point' | 'line' | 'polygon';
    properties: Record<string, string | number>;
    /** Tile coordinates (extent 4096); polygons: rings without the closing point. */
    geometry: [number, number][][];
}

const zigzag = (n: number) => (n << 1) ^ (n >> 31);
const command = (id: number, count: number) => (id & 7) | (count << 3);

function encodeGeometry(f: SynthFeature): number[] {
    const out: number[] = [];
    let cx = 0;
    let cy = 0;
    for (const part of f.geometry) {
        if (f.type === 'point') {
            out.push(command(1, part.length));
            for (const [x, y] of part) {
                out.push(zigzag(x - cx), zigzag(y - cy));
                cx = x;
                cy = y;
            }
            continue;
        }
        const [first, ...rest] = part;
        out.push(command(1, 1), zigzag(first![0] - cx), zigzag(first![1] - cy));
        cx = first![0];
        cy = first![1];
        out.push(command(2, rest.length));
        for (const [x, y] of rest) {
            out.push(zigzag(x - cx), zigzag(y - cy));
            cx = x;
            cy = y;
        }
        if (f.type === 'polygon') out.push(command(7, 1));
    }
    return out;
}

/** One tile with the given layers. */
export function writeTile(layers: Record<string, SynthFeature[]>): Uint8Array {
    const pbf = new PbfWriter();
    for (const [name, features] of Object.entries(layers)) {
        const keys: string[] = [];
        const values: (string | number)[] = [];
        const index = <T>(list: T[], v: T) => {
            const i = list.indexOf(v);
            if (i >= 0) return i;
            list.push(v);
            return list.length - 1;
        };
        const encoded = features.map((f) => ({
            tags: Object.entries(f.properties).flatMap(([k, v]) => [index(keys, k), index(values, v)]),
            type: { point: 1, line: 2, polygon: 3 }[f.type],
            geometry: encodeGeometry(f),
        }));
        pbf.writeMessage(
            3,
            (_: null, p: PbfWriter) => {
                p.writeVarintField(15, 2);
                p.writeStringField(1, name);
                for (const f of encoded)
                    p.writeMessage(
                        2,
                        (_: null, q: PbfWriter) => {
                            q.writePackedVarint(2, f.tags);
                            q.writeVarintField(3, f.type);
                            q.writePackedVarint(4, f.geometry);
                        },
                        null,
                    );
                for (const k of keys) p.writeStringField(3, k);
                for (const v of values)
                    p.writeMessage(
                        4,
                        (_: null, q: PbfWriter) => {
                            if (typeof v === 'string') q.writeStringField(1, v);
                            else q.writeVarintField(5, v);
                        },
                        null,
                    );
                p.writeVarintField(5, 4096);
            },
            null,
        );
    }
    return pbf.finish();
}
