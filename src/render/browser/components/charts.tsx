import type { ComponentRenderProps } from '@openuidev/react-lang';
import { formatDate, formatNumber } from '../../format.js';
import { fillText } from '../../texts.js';
import { asArray, textOf, useReport } from '../context.js';
import { BAR_ROW_PX, groupCategories, MAX_BARS, MAX_SLICES, type ChartSeries } from './chart-data.js';

/** Categorical palette, readable on white and distinct for common colour blindness. */
export const PALETTE = ['#2563eb', '#ea580c', '#059669', '#9333ea', '#dc2626', '#0891b2', '#ca8a04', '#64748b'];

interface SeriesNode {
    props?: { category?: string; values?: unknown };
}

function readSeries(nodes: unknown): ChartSeries[] {
    return asArray(nodes)
        .map((n) => (n as SeriesNode)?.props)
        .filter((p): p is NonNullable<SeriesNode['props']> => !!p)
        .map((p) => ({
            category: p.category ?? '',
            values: asArray(p.values).map((v) => (typeof v === 'number' && isFinite(v) ? v : null)),
        }));
}

function useChart(labelsRaw: unknown, seriesRaw: unknown, max: number) {
    const { texts, numberLocale } = useReport();
    const labels = asArray(labelsRaw).map((l) => textOf(l));
    const series = readSeries(seriesRaw);
    const data = groupCategories(labels, series, max, (count) =>
        fillText(texts['chart.other'], { count: String(count) }),
    );
    return { ...data, labels: data.labels.map((l) => formatDate(l, numberLocale)) };
}

/** Values drawn next to the bars: short when they are large ("18M"), the full number stays in the tooltip. */
function shortValue(value: number | null | undefined, numberLocale: string): string {
    if (typeof value !== 'number' || Math.abs(value) < 100_000) return formatNumber(value, undefined, numberLocale);
    return new Intl.NumberFormat(numberLocale, { notation: 'compact', maximumFractionDigits: 1 }).format(value);
}

function Legend({ series }: { series: ChartSeries[] }) {
    if (series.length < 2) return null;
    return (
        <ul className="r-legend">
            {series.map((s, i) => (
                <li key={i}>
                    <span className="r-swatch" style={{ background: PALETTE[i % PALETTE.length] }} />
                    {s.category}
                </li>
            ))}
        </ul>
    );
}

interface BarProps {
    labels: unknown;
    series: unknown;
    variant?: 'grouped' | 'stacked';
    xLabel?: string;
    yLabel?: string;
}

/** Horizontal bars as HTML rows: height grows with the number of bars, no inner scroll (FR-019). */
export function HorizontalBarChart({ props }: ComponentRenderProps<BarProps>) {
    const { texts, numberLocale } = useReport();
    const data = useChart(props.labels, props.series, MAX_BARS);
    const stacked = props.variant === 'stacked';
    const totals = data.labels.map((_, i) => data.series.reduce((s, ser) => s + (ser.values[i] ?? 0), 0));
    const max = Math.max(1e-9, ...(stacked ? totals : data.series.flatMap((s) => s.values.map((v) => v ?? 0))));
    if (data.labels.length === 0 || data.series.length === 0) return <p className="r-empty">{texts['chart.empty']}</p>;
    return (
        <figure className="r-chart r-hbar">
            {props.xLabel ? <figcaption className="r-axis-label">{props.xLabel}</figcaption> : null}
            <div className="r-hbar-rows" style={{ minHeight: data.labels.length * BAR_ROW_PX }}>
                {data.labels.map((label, i) => (
                    <div className="r-hbar-row" key={i}>
                        <span className="r-hbar-label" title={label}>
                            {label}
                        </span>
                        <span className={`r-hbar-track${stacked ? ' r-stacked' : ''}`}>
                            {data.series.map((s, k) => (
                                <span
                                    key={k}
                                    className="r-hbar-bar"
                                    title={`${s.category}: ${formatNumber(s.values[i], undefined, numberLocale)}`}
                                    style={{
                                        width: `${(Math.max(0, s.values[i] ?? 0) / max) * 100}%`,
                                        background: PALETTE[k % PALETTE.length],
                                    }}
                                />
                            ))}
                        </span>
                        <span className="r-hbar-value">
                            {data.series.length === 1
                                ? formatNumber(data.series[0]!.values[i], undefined, numberLocale)
                                : data.series.map((s) => shortValue(s.values[i], numberLocale)).join(' · ')}
                        </span>
                    </div>
                ))}
            </div>
            <Legend series={data.series} />
        </figure>
    );
}

/** Vertical bars; with many categories they become horizontal rows to stay readable (FR-019). */
export function BarChart(args: ComponentRenderProps<BarProps & { height?: number }>) {
    const { props } = args;
    const { texts, numberLocale } = useReport();
    const data = useChart(props.labels, props.series, MAX_BARS);
    if (data.labels.length > 8) return <HorizontalBarChart {...(args as ComponentRenderProps<BarProps>)} />;
    if (data.labels.length === 0 || data.series.length === 0) return <p className="r-empty">{texts['chart.empty']}</p>;
    const stacked = props.variant === 'stacked';
    const totals = data.labels.map((_, i) => data.series.reduce((s, ser) => s + (ser.values[i] ?? 0), 0));
    const max = Math.max(1e-9, ...(stacked ? totals : data.series.flatMap((s) => s.values.map((v) => v ?? 0))));
    return (
        <figure className="r-chart r-vbar">
            {props.yLabel ? <figcaption className="r-axis-label">{props.yLabel}</figcaption> : null}
            <div className="r-vbar-cols">
                {data.labels.map((label, i) => (
                    <div className="r-vbar-col" key={i}>
                        <span className="r-vbar-value">
                            {stacked
                                ? shortValue(totals[i], numberLocale)
                                : data.series.map((s) => shortValue(s.values[i], numberLocale)).join(' · ')}
                        </span>
                        <span className={`r-vbar-track${stacked ? ' r-stacked' : ''}`}>
                            {data.series.map((s, k) => (
                                <span
                                    key={k}
                                    className="r-vbar-bar"
                                    title={`${s.category}: ${formatNumber(s.values[i], undefined, numberLocale)}`}
                                    style={{
                                        height: `${(Math.max(0, s.values[i] ?? 0) / max) * 100}%`,
                                        background: PALETTE[k % PALETTE.length],
                                    }}
                                />
                            ))}
                        </span>
                        <span className="r-vbar-label" title={label}>
                            {label}
                        </span>
                    </div>
                ))}
            </div>
            {props.xLabel ? <div className="r-axis-label">{props.xLabel}</div> : null}
            <Legend series={data.series} />
        </figure>
    );
}

export function PieChart({ props }: ComponentRenderProps<{ labels: unknown; values: unknown; variant?: string }>) {
    const { texts, numberLocale } = useReport();
    const data = useChart(props.labels, [{ props: { category: '', values: props.values } }], MAX_SLICES);
    const values = (data.series[0]?.values ?? []).map((v) => Math.max(0, v ?? 0));
    const total = values.reduce((a, b) => a + b, 0);
    if (data.labels.length === 0 || total <= 0) return <p className="r-empty">{texts['chart.empty']}</p>;
    const r = 80;
    const inner = props.variant === 'donut' ? 48 : 0;
    let angle = -Math.PI / 2;
    const arcs = values.map((v, i) => {
        const start = angle;
        const sweep = (v / total) * Math.PI * 2;
        angle += sweep;
        if (sweep >= Math.PI * 2 - 1e-6) {
            return <circle key={i} cx="0" cy="0" r={r} fill={PALETTE[i % PALETTE.length]} />;
        }
        const large = sweep > Math.PI ? 1 : 0;
        const p = (a: number, rad: number) => `${(Math.cos(a) * rad).toFixed(3)} ${(Math.sin(a) * rad).toFixed(3)}`;
        return (
            <path
                key={i}
                d={`M ${p(start, r)} A ${r} ${r} 0 ${large} 1 ${p(angle, r)} L 0 0 Z`}
                fill={PALETTE[i % PALETTE.length]}
            >
                <title>{`${data.labels[i]}: ${formatNumber(v, undefined, numberLocale)}`}</title>
            </path>
        );
    });
    return (
        <figure className="r-chart r-pie">
            <svg viewBox="-90 -90 180 180" role="img" width="180" height="180">
                {arcs}
                {inner > 0 ? <circle cx="0" cy="0" r={inner} fill="var(--r-card-bg)" /> : null}
            </svg>
            <ul className="r-legend r-legend-col">
                {data.labels.map((label, i) => (
                    <li key={i}>
                        <span className="r-swatch" style={{ background: PALETTE[i % PALETTE.length] }} />
                        <span className="r-legend-label">{label}</span>
                        <span className="r-legend-value">{formatNumber(values[i], undefined, numberLocale)}</span>
                    </li>
                ))}
            </ul>
        </figure>
    );
}
