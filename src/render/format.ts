/**
 * Number formatting by declared format and report language (research R3). Shared by Node (placeholders)
 * and the page (cells, axes): no Node-only imports.
 */
import type { NumberFormat } from '../modules/types.js';
import type { ReportLocale } from './types.js';

export const MISSING_VALUE = '—';

const OPTIONS: Record<NumberFormat, Intl.NumberFormatOptions> = {
    // 'always': Italian CLDR data would otherwise leave four-digit numbers unseparated (1250 instead of 1.250).
    count: { maximumFractionDigits: 0, useGrouping: 'always' },
    percent: { style: 'percent', maximumFractionDigits: 0 },
    decimal: { maximumFractionDigits: 2, useGrouping: 'always' },
};

const cache = new Map<string, Intl.NumberFormat>();

function formatter(format: NumberFormat, numberLocale: string): Intl.NumberFormat {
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

const ISO_DATE = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/;

/** Whether a text is a date or month as modules write them (YYYY-MM-DD, YYYY-MM). */
export const isIsoDate = (text: string): boolean => ISO_DATE.test(text);

/** An ISO date ("2026-12-14") or month ("2026-12") in the report locale; any other text as it is. */
export function formatDate(text: string, numberLocale: string): string {
    const m = ISO_DATE.exec(text);
    if (!m) return text;
    const at = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3] ?? 1));
    if (Number.isNaN(at)) return text;
    const options: Intl.DateTimeFormatOptions = m[3]
        ? { day: 'numeric', month: 'short', year: 'numeric' }
        : { month: 'short', year: 'numeric' };
    return dateFormatter(numberLocale, options).format(at);
}

export function formatNumber(value: unknown, format: NumberFormat | undefined, numberLocale: string): string {
    if (typeof value !== 'number' || !Number.isFinite(value)) return MISSING_VALUE;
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
