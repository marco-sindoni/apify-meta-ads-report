import type { ComponentRenderProps } from '@openuidev/react-lang';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { NumberFormat } from '../../../modules/types.js';
import { ZONE_COLORS } from '../../components-spec.js';
import { formatHour, formatNumber, formatWeekday } from '../../format.js';
import { fillText } from '../../texts.js';
import { asArray, useReport } from '../context.js';
import { classColor, classOf, classRange, zoneClasses, type ZoneClasses } from './ZoneMap.js';

/** Up to this container width the grid turns: days as columns, hours as rows (research R7). */
export const WEEK_GRID_NARROW = 480;

interface WeekCell {
    day: number;
    hour: number;
    value: number | null;
    uncovered: boolean;
}

/** Percent values get fixed classes 0–20–40–60–80–100% (research R7). */
const PERCENT_CLASSES: ZoneClasses = { min: 0, max: 1, count: ZONE_COLORS.length };

function cellsOf(rows: readonly unknown[], value: string): { cells: WeekCell[]; hidden: number } {
    const seen = new Set<number>();
    const cells: WeekCell[] = [];
    for (const row of rows) {
        const r = (row && typeof row === 'object' ? row : {}) as Record<string, unknown>;
        const { day, hour } = r;
        if (
            typeof day !== 'number' ||
            typeof hour !== 'number' ||
            !Number.isInteger(day) ||
            !Number.isInteger(hour) ||
            day < 0 ||
            day > 6 ||
            hour < 0 ||
            hour > 23 ||
            seen.has(day * 24 + hour)
        ) {
            continue;
        }
        seen.add(day * 24 + hour);
        const raw = r[value];
        cells.push({
            day,
            hour,
            value: typeof raw === 'number' && Number.isFinite(raw) ? raw : null,
            uncovered: r.uncovered === true,
        });
    }
    return { cells, hidden: rows.length - cells.length };
}

/** Width of the element, followed while the page is resized. */
function useWidth() {
    const ref = useRef<HTMLDivElement>(null);
    const [width, setWidth] = useState<number | null>(null);
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        setWidth(el.clientWidth);
        if (typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(() => setWidth(el.clientWidth));
        observer.observe(el);
        return () => observer.disconnect();
    }, []);
    return { ref, width };
}

export function WeekGrid({
    props,
}: ComponentRenderProps<{ rows: unknown; value: string; caption?: string; format?: NumberFormat }>) {
    const { texts, numberLocale } = useReport();
    const rows = asArray(props.rows);
    const { cells, hidden } = useMemo(() => cellsOf(rows, props.value), [rows, props.value]);
    const { ref, width } = useWidth();
    const [selected, setSelected] = useState<WeekCell | null>(null);
    const format = props.format ?? 'decimal';
    const fmt = (v: number | null) => (v === null ? texts['weekGrid.inactive'] : formatNumber(v, format, numberLocale));
    const values = cells.map((c) => c.value).filter((v): v is number => v !== null);
    const classes = format === 'percent' ? (values.length > 0 ? PERCENT_CLASSES : undefined) : zoneClasses(values);
    const hasNull = cells.some((c) => c.value === null);
    const hasUncovered = cells.some((c) => c.uncovered);
    const narrow = width !== null && width <= WEEK_GRID_NARROW;
    const day = (d: number) => formatWeekday(d, numberLocale);
    const hour = (h: number) => formatHour(h, numberLocale);
    const where = (c: WeekCell) => `${day(c.day)} ${hour(c.hour)}–${hour(c.hour + 1)}`;
    const notShown =
        hidden > 0
            ? fillText(texts['weekGrid.notShown'], { count: formatNumber(hidden, 'count', numberLocale) })
            : null;

    if (cells.length === 0) {
        return (
            <figure className="r-week" ref={ref}>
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
    // Grid positions: horizontal = days as rows, 24 hour columns; narrow = hours as rows, 7 day columns.
    const position = (d: number, h: number) =>
        narrow ? { gridRow: h + 2, gridColumn: d + 2 } : { gridRow: d + 2, gridColumn: h + 2 };

    return (
        <figure className="r-week" ref={ref}>
            <div
                className={`r-week-grid${narrow ? ' r-week-narrow' : ''}`}
                role="img"
                aria-label={props.caption ?? ''}
                style={{
                    gridTemplateColumns: narrow ? 'auto repeat(7, minmax(0, 1fr))' : 'auto repeat(24, minmax(0, 1fr))',
                }}
            >
                {Array.from({ length: 7 }, (_, d) => (
                    <span
                        key={`d${d}`}
                        className="r-week-label"
                        style={narrow ? { gridRow: 1, gridColumn: d + 2 } : { gridRow: d + 2, gridColumn: 1 }}
                    >
                        {day(d)}
                    </span>
                ))}
                {Array.from({ length: 24 }, (_, h) =>
                    narrow || h % 3 === 0 ? (
                        <span
                            key={`h${h}`}
                            className="r-week-label r-week-hour"
                            style={narrow ? { gridRow: h + 2, gridColumn: 1 } : { gridRow: 1, gridColumn: h + 2 }}
                        >
                            {hour(h)}
                        </span>
                    ) : null,
                )}
                {cells.map((c) => (
                    <button
                        type="button"
                        key={`${c.day}-${c.hour}`}
                        className={`r-week-cell${c.value === null || !classes ? ' r-week-na' : ''}${c.uncovered ? ' r-week-uncovered' : ''}${selected === c ? ' r-week-selected' : ''}`}
                        style={{
                            ...position(c.day, c.hour),
                            ...(c.value !== null && classes
                                ? { background: classColor(classOf(c.value, classes), classes) }
                                : {}),
                        }}
                        title={`${where(c)}: ${fmt(c.value)}`}
                        aria-label={`${where(c)}: ${fmt(c.value)}`}
                        onClick={() => setSelected(c)}
                    />
                ))}
            </div>
            <figcaption className="r-map-caption">
                {props.caption ? <span>{props.caption}</span> : null}
                <span className="r-zone-legend" aria-label={texts['weekGrid.legend']}>
                    {legend.map((l, k) => (
                        <span key={k} className="r-zone-legend-item">
                            <span className="r-zone-swatch" style={{ background: l.color }} />
                            {l.text}
                        </span>
                    ))}
                    {hasNull ? (
                        <span className="r-zone-legend-item">
                            <span className="r-zone-swatch r-zone-swatch-na" />
                            {texts['weekGrid.inactive']}
                        </span>
                    ) : null}
                    {hasUncovered ? (
                        <span className="r-zone-legend-item">
                            <span className="r-zone-swatch r-week-swatch-uncovered" />
                            {texts['weekGrid.uncovered']}
                        </span>
                    ) : null}
                </span>
                {notShown ? <span className="r-map-note">{notShown}</span> : null}
                {selected ? (
                    <span className="r-map-selected">{`${where(selected)}: ${fmt(selected.value)}`}</span>
                ) : null}
            </figcaption>
        </figure>
    );
}
