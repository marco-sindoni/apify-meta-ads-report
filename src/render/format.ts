/**
 * Number formatting by declared format and report language (research R3). Shared by Node (placeholders)
 * and the page (cells, axes): no Node-only imports.
 */
import type { NumberFormat } from '../modules/types.js';
import { decodeWeekband, MAX_BAND_HOUR } from '../modules/weekband.js';
import type { ReportLocale } from './types.js';

export const MISSING_VALUE = '—';

type NumericFormat = Exclude<NumberFormat, 'weekday' | 'hour' | 'weekband'>;

const OPTIONS: Record<NumericFormat, Intl.NumberFormatOptions> = {
    // 'always': Italian CLDR data would otherwise leave four-digit numbers unseparated (1250 instead of 1.250).
    count: { maximumFractionDigits: 0, useGrouping: 'always' },
    score: { maximumFractionDigits: 0, useGrouping: 'always' },
    rating: { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: 'always' },
    percent: { style: 'percent', maximumFractionDigits: 0 },
    decimal: { maximumFractionDigits: 2, useGrouping: 'always' },
    coordinate: { minimumFractionDigits: 5, maximumFractionDigits: 5, useGrouping: false },
};

const cache = new Map<string, Intl.NumberFormat>();

function formatter(format: NumericFormat, numberLocale: string): Intl.NumberFormat {
    const key = `${numberLocale}|${format}`;
    let f = cache.get(key);
    if (!f) {
        f = new Intl.NumberFormat(numberLocale, OPTIONS[format]);
        cache.set(key, f);
    }
    return f;
}

const dateCache = new Map<string, Intl.DateTimeFormat>();

function dateFormatter(numberLocale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
    const key = `${numberLocale}|${JSON.stringify(options)}`;
    let f = dateCache.get(key);
    if (!f) {
        f = new Intl.DateTimeFormat(numberLocale, { ...options, timeZone: 'UTC' });
        dateCache.set(key, f);
    }
    return f;
}

/** Short day name, 0 = Monday (2024-01-01 was a Monday). */
export function formatWeekday(day: number, numberLocale: string): string {
    if (!Number.isInteger(day) || day < 0 || day > 6) return MISSING_VALUE;
    return dateFormatter(numberLocale, { weekday: 'short' }).format(Date.UTC(2024, 0, 1 + day));
}

/** Hour 0–30 in the locale's clock ("20" / "8 PM"); 24 is "24" on 24-hour clocks; past 24 = next day. */
export function formatHour(hour: number, numberLocale: string): string {
    if (!Number.isInteger(hour) || hour < 0 || hour > MAX_BAND_HOUR) return MISSING_VALUE;
    const f = dateFormatter(numberLocale, { hour: 'numeric' });
    const text = f.format(Date.UTC(2024, 0, 1, hour % 24));
    if (hour === 24 && /^\p{Nd}+$/u.test(text)) return '24';
    return text;
}

export function formatWeekband(value: number, numberLocale: string): string {
    const b = decodeWeekband(value);
    if (!b) return MISSING_VALUE;
    const days =
        b.dayFrom === b.dayTo
            ? formatWeekday(b.dayFrom, numberLocale)
            : `${formatWeekday(b.dayFrom, numberLocale)}–${formatWeekday(b.dayTo, numberLocale)}`;
    return `${days} ${formatHour(b.fromHour, numberLocale)}–${formatHour(b.toHour, numberLocale)}`;
}

export function formatNumber(value: unknown, format: NumberFormat | undefined, numberLocale: string): string {
    if (typeof value !== 'number' || !Number.isFinite(value)) return MISSING_VALUE;
    if (format === 'weekday') return formatWeekday(value, numberLocale);
    if (format === 'hour') return formatHour(value, numberLocale);
    if (format === 'weekband') return formatWeekband(value, numberLocale);
    return formatter(format ?? 'decimal', numberLocale).format(value);
}

/** Report locale from the composition language (data-model.md ReportLocale). */
export function reportLocale(language: string): ReportLocale {
    const tag = (language || 'en').trim();
    const primary = tag.toLowerCase().split(/[-_]/)[0] ?? 'en';
    if (primary === 'it') return { language: tag, numberLocale: 'it-IT', texts: 'it' };
    if (primary === 'en') return { language: tag, numberLocale: 'en-US', texts: 'en' };
    let numberLocale = 'en-US';
    try {
        const supported = Intl.NumberFormat.supportedLocalesOf([tag]);
        if (supported.length > 0) numberLocale = supported[0]!;
    } catch {
        // invalid tag: keep en-US
    }
    return { language: tag, numberLocale, texts: 'en' };
}
