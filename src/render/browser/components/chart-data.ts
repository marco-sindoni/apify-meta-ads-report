/** Limits and category grouping for charts and tables (research R4, FR-020): pure, tested in Node. */

/** Rows per table page. */
export const PAGE_SIZE = 25;

export const MAX_BARS = 15;
export const MAX_SLICES = 7;
export const BAR_ROW_PX = 28;

export interface ChartSeries {
    category: string;
    values: (number | null)[];
}

export interface ChartData {
    labels: string[];
    series: ChartSeries[];
    /** Number of categories merged into the last label, 0 if none. */
    otherCount: number;
}

/** "2026-12", "2026-12-14", "18-24", "65+", and the age row without a band. */
const SCALE_LABEL = /^(\d{4}-\d{2}(-\d{2})?|\d{2}-\d{2}|\d{2}\+|Unknown|Non indicato)$/;

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/**
 * Dates, months and age bands: order kept, only the last `max` shown (they are a scale, not a ranking).
 * One series: sorted by value, largest first, cut to `max` with the rest summed into "Other".
 * Several series: order kept, the rest summed per series.
 */
export function groupCategories(
    labels: readonly string[],
    series: readonly ChartSeries[],
    max: number,
    otherLabel: (count: number) => string,
): ChartData {
    const n = labels.length;
    const clean = series.map((s) => ({ category: s.category, values: labels.map((_, i) => num(s.values[i])) }));
    let order = labels.map((_, i) => i);
    if (n > 0 && labels.every((l) => SCALE_LABEL.test(l))) {
        const last = order.slice(-max);
        return {
            labels: last.map((i) => labels[i]!),
            series: clean.map((s) => ({ category: s.category, values: last.map((i) => s.values[i]!) })),
            otherCount: 0,
        };
    }
    if (clean.length === 1) {
        const v = clean[0]!.values;
        order.sort((a, b) => (v[b] ?? -Infinity) - (v[a] ?? -Infinity) || a - b);
    }
    if (n <= max) {
        return {
            labels: order.map((i) => labels[i]!),
            series: clean.map((s) => ({ category: s.category, values: order.map((i) => s.values[i]!) })),
            otherCount: 0,
        };
    }
    const keep = order.slice(0, max - 1);
    const rest = order.slice(max - 1);
    order = keep;
    return {
        labels: [...keep.map((i) => labels[i]!), otherLabel(rest.length)],
        series: clean.map((s) => ({
            category: s.category,
            values: [...keep.map((i) => s.values[i]!), rest.reduce((sum, i) => sum + (s.values[i] ?? 0), 0)],
        })),
        otherCount: rest.length,
    };
}
