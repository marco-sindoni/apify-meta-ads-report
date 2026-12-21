import type { ComponentRenderProps } from '@openuidev/react-lang';
import { useId, useMemo, useState } from 'react';
import type { NumberFormat } from '../../../modules/types.js';
import { ZONE_COLORS } from '../../components-spec.js';
import { formatNumber } from '../../format.js';
import { isValidPoint } from '../../map/projection.js';
import { fillText } from '../../texts.js';
import { asArray, textOf, useReport } from '../context.js';
import { MapStage, toFrame, useFrame } from './MapStage.js';

interface ZoneCell {
    label: string;
    value: number | null;
    x: number;
    y: number;
    w: number;
    h: number;
}

interface ZoneRow {
    south: number;
    west: number;
    north: number;
    east: number;
}

function boundsOf(r: Record<string, unknown>): ZoneRow | undefined {
    const { south, west, north, east } = r;
    if (!isValidPoint({ lat: south, lng: west }) || !isValidPoint({ lat: north, lng: east })) return undefined;
    const b = { south, west, north, east } as ZoneRow;
    return b.north > b.south && b.east > b.west ? b : undefined;
}

export interface ZoneClasses {
    min: number;
    max: number;
    count: number;
    /** Whole values per class (e.g. counts): classes "0", "1" or "0 – 1", "2 – 3", never overlapping. */
    wholeStep?: number;
}

/**
 * Classes between min and max: whole-number bins when every value is a whole number (counts), equal intervals
 * otherwise, one class when every value is the same.
 */
export function zoneClasses(values: readonly number[]): ZoneClasses | undefined {
    if (values.length === 0) return undefined;
    const min = Math.min(...values);
    const max = Math.max(...values);
    if (min === max) return { min, max, count: 1 };
    if (values.every(Number.isInteger)) {
        const wholeStep = Math.ceil((max - min + 1) / ZONE_COLORS.length);
        return { min, max, count: Math.ceil((max - min + 1) / wholeStep), wholeStep };
    }
    return { min, max, count: ZONE_COLORS.length };
}

/** Class index of a value, 0 = lowest. */
export function classOf(v: number, c: ZoneClasses): number {
    if (c.count === 1) return 0;
    if (c.wholeStep) return Math.min(c.count - 1, Math.floor((Math.round(v) - c.min) / c.wholeStep));
    return Math.min(c.count - 1, Math.floor(((v - c.min) / (c.max - c.min)) * c.count));
}

/** Legend bounds of a class: [from, to], equal when the class holds one value. */
export function classRange(k: number, c: ZoneClasses): [number, number] {
    if (c.count === 1) return [c.min, c.min];
    if (c.wholeStep) {
        const from = c.min + k * c.wholeStep;
        return [from, Math.min(c.max, from + c.wholeStep - 1)];
    }
    const step = (c.max - c.min) / c.count;
    return [c.min + step * k, c.min + step * (k + 1)];
}

/** Color of a class, spread over the whole scale when there are fewer classes than colors. */
export function classColor(k: number, c: ZoneClasses): string {
    const last = ZONE_COLORS.length - 1;
    return ZONE_COLORS[c.count === 1 ? last : Math.round((k * last) / (c.count - 1))]!;
}

export function ZoneMap({
    props,
}: ComponentRenderProps<{ rows: unknown; value: string; caption?: string; format?: NumberFormat }>) {
    const { texts, basemap, numberLocale } = useReport();
    const patternId = `r-zone-na-${useId().replace(/[^A-Za-z0-9_-]/g, '')}`;
    const rows = asArray(props.rows) as Record<string, unknown>[];
    const valid = rows
        .map((r) => ({ r, b: r && typeof r === 'object' ? boundsOf(r) : undefined }))
        .filter((x): x is { r: Record<string, unknown>; b: ZoneRow } => x.b !== undefined);
    const hidden = rows.length - valid.length;
    const frame = useFrame(
        valid.flatMap(({ b }) => [
            { lat: b.south, lng: b.west },
            { lat: b.north, lng: b.east },
        ]),
        [rows],
    );
    const format = props.format ?? 'decimal';
    const fmt = (v: number | null) => (v === null ? texts['zoneMap.noValue'] : formatNumber(v, format, numberLocale));

    const cells: ZoneCell[] = useMemo(() => {
        if (!frame) return [];
        return valid.map(({ r, b }) => {
            const nw = toFrame({ lat: b.north, lng: b.west }, frame);
            const se = toFrame({ lat: b.south, lng: b.east }, frame);
            const raw = r[props.value];
            return {
                label: textOf(r.label) || textOf(r.ref),
                value: typeof raw === 'number' && Number.isFinite(raw) ? raw : null,
                x: nw.x,
                y: nw.y,
                w: se.x - nw.x,
                h: se.y - nw.y,
            };
        });
    }, [frame, props.value]);
    const classes = zoneClasses(cells.map((c) => c.value).filter((v): v is number => v !== null));
    const hasNull = cells.some((c) => c.value === null);
    const [selected, setSelected] = useState<ZoneCell | null>(null);
    const notShown =
        hidden > 0 ? fillText(texts['zoneMap.notShown'], { count: formatNumber(hidden, 'count', numberLocale) }) : null;

    if (!frame) {
        return (
            <figure className="r-map">
                <p className="r-empty">{texts['chart.empty']}</p>
                {notShown ? <figcaption className="r-map-note">{notShown}</figcaption> : null}
            </figure>
        );
    }

    const legend = classes
        ? Array.from({ length: classes.count }, (_, k) => {
              const [from, to] = classRange(k, classes);
              return { color: classColor(k, classes), text: from === to ? fmt(from) : `${fmt(from)} – ${fmt(to)}` };
          })
        : [];

    return (
        <MapStage
            frame={frame}
            ariaLabel={props.caption ?? ''}
            draw={({ dragging }) => (
                <>
                    <defs>
                        <pattern id={patternId} width="8" height="8" patternUnits="userSpaceOnUse">
                            <rect width="8" height="8" className="r-zone-na-bg" />
                            <path d="M0 8 L8 0" className="r-zone-na-line" />
                        </pattern>
                    </defs>
                    {cells.map((c, i) => (
                        <rect
                            key={i}
                            className={`r-zone${selected === c ? ' r-zone-selected' : ''}`}
                            x={c.x}
                            y={c.y}
                            width={c.w}
                            height={c.h}
                            fill={
                                c.value === null || !classes
                                    ? `url(#${patternId})`
                                    : classColor(classOf(c.value, classes), classes)
                            }
                            onClick={() => {
                                if (!dragging()) setSelected(c);
                            }}
                        >
                            <title>{`${c.label}: ${fmt(c.value)}`}</title>
                        </rect>
                    ))}
                </>
            )}
            caption={
                <>
                    {props.caption ? <span>{props.caption}</span> : null}
                    <span className="r-zone-legend" aria-label={texts['zoneMap.legend']}>
                        {legend.map((l, k) => (
                            <span key={k} className="r-zone-legend-item">
                                <span className="r-zone-swatch" style={{ background: l.color }} />
                                {l.text}
                            </span>
                        ))}
                        {hasNull ? (
                            <span className="r-zone-legend-item">
                                <span className="r-zone-swatch r-zone-swatch-na" />
                                {texts['zoneMap.noValue']}
                            </span>
                        ) : null}
                    </span>
                    {basemap?.kind !== 'tiles' ? <span className="r-map-note">{texts['map.neutral']}</span> : null}
                    {notShown ? <span className="r-map-note">{notShown}</span> : null}
                    {selected ? (
                        <span className="r-map-selected">{`${selected.label}: ${fmt(selected.value)}`}</span>
                    ) : null}
                </>
            }
        />
    );
}
