import type { ComponentRenderProps } from '@openuidev/react-lang';
import { useMemo, useState } from 'react';
import { MAP_HIGHLIGHTED_ROWS } from '../../components-spec.js';
import { formatNumber } from '../../format.js';
import { isValidPoint, type Point } from '../../map/projection.js';
import { fillText } from '../../texts.js';
import { asArray, textOf, useReport } from '../context.js';
import { MapStage, toFrame, useFrame } from './MapStage.js';

const CLUSTER_PX = 26;

interface MapPoint extends Point {
    name: string;
    highlighted: boolean;
    x: number;
    y: number;
}

interface Cluster {
    x: number;
    y: number;
    points: MapPoint[];
}

/** Groups points closer than CLUSTER_PX on screen (FR-023). */
function cluster(points: MapPoint[], unit: number): Cluster[] {
    const cells = new Map<string, Cluster>();
    for (const p of points) {
        const key = `${Math.floor(p.x / unit)}:${Math.floor(p.y / unit)}`;
        const c = cells.get(key);
        if (c) c.points.push(p);
        else cells.set(key, { x: 0, y: 0, points: [p] });
    }
    return [...cells.values()].map((c) => ({
        points: c.points,
        x: c.points.reduce((s, p) => s + p.x, 0) / c.points.length,
        y: c.points.reduce((s, p) => s + p.y, 0) / c.points.length,
    }));
}

export function PlaceMap({ props }: ComponentRenderProps<{ rows: unknown; caption?: string }>) {
    const { texts, basemap, numberLocale } = useReport();
    const rows = asArray(props.rows) as Record<string, unknown>[];
    const valid = rows.map((r, i) => ({ r, i })).filter(({ r }) => r && isValidPoint({ lat: r.lat, lng: r.lng }));
    const hidden = rows.length - valid.length;
    const frame = useFrame(
        valid.map(({ r }) => ({ lat: r.lat as number, lng: r.lng as number })),
        [rows],
    );
    const points: MapPoint[] = useMemo(() => {
        if (!frame) return [];
        return valid.map(({ r, i }) => {
            const p = { lat: r.lat as number, lng: r.lng as number };
            return {
                ...p,
                ...toFrame(p, frame),
                name: textOf(r.name) || textOf(r.title),
                highlighted: i < MAP_HIGHLIGHTED_ROWS,
            };
        });
    }, [frame]);
    const [selected, setSelected] = useState<Cluster | null>(null);
    const notShown =
        hidden > 0 ? fillText(texts['map.notShown'], { count: formatNumber(hidden, 'count', numberLocale) }) : null;

    if (!frame) {
        return (
            <figure className="r-map">
                <p className="r-empty">{texts['chart.empty']}</p>
                {notShown ? <figcaption className="r-map-note">{notShown}</figcaption> : null}
            </figure>
        );
    }

    return (
        <MapStage
            frame={frame}
            ariaLabel={props.caption ?? ''}
            draw={({ factor, dragging }) => {
                const r = 6 / factor;
                return cluster(points, CLUSTER_PX / factor).map((cl, i) => {
                    const hl = cl.points.some((p) => p.highlighted);
                    const many = cl.points.length > 1;
                    return (
                        <g
                            key={i}
                            className={`r-map-point${hl ? ' r-map-hl' : ''}`}
                            onClick={() => {
                                if (!dragging()) setSelected(cl);
                            }}
                        >
                            <title>{cl.points.map((p) => p.name).join(', ')}</title>
                            <circle cx={cl.x} cy={cl.y} r={many ? r * 1.8 : r} />
                            {many ? (
                                <text x={cl.x} y={cl.y} dy="0.35em" textAnchor="middle" fontSize={11 / factor}>
                                    {String(cl.points.length)}
                                </text>
                            ) : null}
                        </g>
                    );
                });
            }}
            caption={
                <>
                    {props.caption ? <span>{props.caption}</span> : null}
                    <span className="r-map-note">
                        <span className="r-map-key" /> {texts['map.highlighted']}
                    </span>
                    {basemap?.kind !== 'tiles' ? <span className="r-map-note">{texts['map.neutral']}</span> : null}
                    {notShown ? <span className="r-map-note">{notShown}</span> : null}
                    {selected ? (
                        <span className="r-map-selected">{selected.points.map((p) => p.name).join(', ')}</span>
                    ) : null}
                </>
            }
        />
    );
}
