import type { Catalog } from '../../modules/catalog.js';
import type { ResultStore } from '../../modules/store.js';
import { formatNumber } from '../../render/format.js';
import { placeholderFormat } from './fields.js';
import { PLACEHOLDER_PATTERN } from './placeholders.js';

/** A number written in a text, with its position (spec 012, research R6). */
export interface NumberInText {
    start: number;
    end: number;
    raw: string;
}

/**
 * Numbers in a text outside placeholders: ASCII digit runs with grouping, decimal or clock separators and an optional
 * percent sign, not glued to letters ("B3", "Route66" are names, not numbers). Digits of other scripts are not
 * matched: they stay for the digit check, which no repair passes.
 */
const NUMBER = /(?<![\p{L}\p{Nd}_])\d+(?:[.,:]\d+)*(?:\s?%)?(?![\p{L}\p{Nd}_])/gu;

export function numbersInText(text: string): NumberInText[] {
    const masked = text.replace(PLACEHOLDER_PATTERN, (m) => ' '.repeat(m.length));
    return [...masked.matchAll(NUMBER)].map((m) => ({ start: m.index, end: m.index + m[0].length, raw: m[0] }));
}

function separators(numberLocale: string): { group: string; decimal: string } {
    const parts = new Intl.NumberFormat(numberLocale).formatToParts(12345.6);
    return {
        group: parts.find((p) => p.type === 'group')?.value ?? ',',
        decimal: parts.find((p) => p.type === 'decimal')?.value ?? '.',
    };
}

/** Value of a written number in the report locale, or undefined when it is not a plain number. */
export function parseWritten(raw: string, numberLocale: string): { value: number; percent: boolean } | undefined {
    const percent = /%$/.test(raw);
    let body = raw.replace(/\s?%$/, '');
    if (body.includes(':')) return undefined;
    const { group, decimal } = separators(numberLocale);
    const groupPattern = new RegExp(`^\\d{1,3}(?:\\${group}\\d{3})+(?:\\${decimal}\\d+)?$`);
    if (groupPattern.test(body)) body = body.split(group).join('');
    if (body.split(decimal).length > 2) return undefined;
    body = body.replace(decimal, '.');
    if (!/^\d+(?:\.\d+)?$/.test(body)) return undefined;
    return { value: Number(body), percent };
}

const normalize = (text: string) => text.replace(/[\s\u00A0\u202F]/g, '');

/** "22" or "22:00" as an hour 0–24. */
function writtenHour(raw: string): number | undefined {
    const m = /^(\d{1,2})(?::00)?$/.exec(raw);
    const hour = m ? Number(m[1]) : NaN;
    return Number.isInteger(hour) && hour >= 0 && hour <= 24 ? hour : undefined;
}

/**
 * The only offered placeholder whose value the written number stands for: same text as the renderer would print, or
 * same value (percent as a share, hour as a clock time). Undefined when none or more than one matches: a number is
 * never replaced by guess (FR-006 a).
 */
export function matchPlaceholder(
    raw: string,
    placeholders: readonly string[],
    store: ResultStore,
    catalog: Catalog,
    numberLocale: string,
): string | undefined {
    const written = parseWritten(raw, numberLocale);
    const hour = writtenHour(raw);
    const matches = placeholders.filter((key) => {
        const value = store.get(key);
        if (typeof value !== 'number' || !Number.isFinite(value)) return false;
        const format = placeholderFormat(key, store, catalog);
        if (normalize(formatNumber(value, format, numberLocale)) === normalize(raw)) return true;
        if (format === 'hour') return hour !== undefined && hour === value;
        if (format === 'weekday' || format === 'weekband' || format === 'coordinate' || !written) return false;
        if (format === 'percent') return written.percent && Math.abs(written.value / 100 - value) < 1e-9;
        return !written.percent && written.value === value;
    });
    return matches.length === 1 ? matches[0] : undefined;
}
