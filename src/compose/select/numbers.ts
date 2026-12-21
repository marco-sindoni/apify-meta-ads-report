import type { PlannedRun } from '../types.js';

/**
 * Numbers of the question that no setting of the chosen runs uses (009 real runs: "a rating below 4.5"
 * was dropped without a word). Code only, on digits: words are fragile to typos and languages.
 *
 * A number matches when one of its readings equals a numeric setting or a setting text that is a number
 * (or holds it: a date, "-20%"): "1,000" and "1.000" read as 1000 or 1; "4,5" and "4.5" as 4.5 or 45; "1k" also as
 * 1000; "3 months" also as 90 days.
 */
export function unusedNumbers(question: string, runs: readonly Pick<PlannedRun, 'params'>[]): string[] {
    const used = new Set<number>();
    const collect = (value: unknown): void => {
        if (typeof value === 'number' && Number.isFinite(value)) used.add(value);
        else if (typeof value === 'string') {
            for (const m of value.matchAll(/\d+(?:[.,]\d+)?/g)) used.add(Number(m[0].replace(',', '.')));
        } else if (Array.isArray(value)) value.forEach(collect);
        else if (value && typeof value === 'object') Object.values(value).forEach(collect);
    };
    for (const run of runs) collect(run.params);

    const unused: string[] = [];
    for (const match of question.matchAll(NUMBER)) {
        const text = match[0];
        const readings = numberReadings(text, question.slice((match.index ?? 0) + text.length));
        if (!readings.some((r) => used.has(r)) && !unused.includes(text)) unused.push(text);
    }
    return unused;
}

/** Digits with thousands or decimal separators, or a clock time. */
const NUMBER = /\d+(?::\d{2}|(?:[.,\u202F\u00A0 ]\d+)*)/g;

/** Settings count days: a number of weeks, months or years also reads as days. */
const DAYS_IN_UNIT: readonly [string, readonly number[]][] = [
    ['week', [7]],
    ['settiman', [7]],
    ['mont', [30, 31]],
    ['mes', [30, 31]],
    ['quarter', [90]],
    ['trimestr', [90]],
    ['year', [365]],
    ['ann', [365]],
];

function numberReadings(text: string, after: string): number[] {
    const clock = /^(\d{1,2}):\d{2}$/.exec(text);
    if (clock) return [Number(clock[1])];
    const parts = text.split(/[.,\u202F\u00A0 ]/);
    const readings = new Set<number>([Number(parts.join(''))]);
    // One separator: also a decimal number (4.5, 4,5).
    if (parts.length === 2) readings.add(Number(`${parts[0]}.${parts[1]}`));
    // A grouped number with spaces may also be two numbers: the first one counts.
    if (/[\u202F\u00A0 ]/.test(text)) readings.add(Number(parts[0]));
    const scaled = /^\s*(k\b|mila\b|thousand\b)/i.test(after);
    for (const r of [...readings]) if (scaled) readings.add(r * 1000);
    const unit = /^[\s-]*(week|settiman|month|mes[ei]|quarter|trimestr|year|ann[oi])/i.exec(after)?.[1]?.toLowerCase();
    const days = unit ? DAYS_IN_UNIT.filter(([u]) => unit.startsWith(u)).flatMap(([, d]) => d) : [];
    for (const r of [...readings]) for (const d of days) readings.add(r * d);
    return [...readings].filter(Number.isFinite);
}
