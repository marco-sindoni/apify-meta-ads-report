import type { DayHours, Interval, Language, OvernightDayHours } from '../types.js';

/**
 * Grammar of one day's opening-hours text (research R1):
 *
 *   day      := closed | open24h | range ("," range)*
 *   range    := time sep time
 *   time     := H[:MM] [AM|PM]          H = 0..24 (1..12 with AM/PM), MM = 00..59
 *   sep      := "to" | "-" | "–" | "—"
 *
 * Times are minutes since midnight. An end of "00" (or 12 AM) closes at the end of the day (1440);
 * an end before the start crosses midnight and is split between the day and the next one;
 * a single range with start equal to end ("00 to 00") means open all day.
 */

const KEYWORDS: Record<'it' | 'en', { closed: string[]; open24h: string[] }> = {
    it: { closed: ['chiuso'], open24h: ['aperto 24 ore su 24'] },
    en: { closed: ['closed'], open24h: ['open 24 hours'] },
};

function keywordsFor(language: Language): { closed: string[]; open24h: string[] } {
    if (language === 'unsupported') {
        return {
            closed: [...KEYWORDS.it.closed, ...KEYWORDS.en.closed],
            open24h: [...KEYWORDS.it.open24h, ...KEYWORDS.en.open24h],
        };
    }
    return KEYWORDS[language];
}

const TIME = String.raw`(\d{1,2})(?::(\d{2}))?(?:\s*([AaPp])\.?\s*[Mm]\.?)?`;
const RANGE = new RegExp(String.raw`^${TIME}\s*(?:to|-|–|—)\s*${TIME}$`, 'i');

interface ClockTime {
    hours: number;
    minutes: number;
    meridiem: 'a' | 'p' | null;
}

function toMinutes(t: ClockTime, meridiem: 'a' | 'p' | null): number | null {
    if (t.minutes > 59) return null;
    if (meridiem) {
        if (t.hours < 1 || t.hours > 12) return null;
        const h = (t.hours % 12) + (meridiem === 'p' ? 12 : 0);
        return h * 60 + t.minutes;
    }
    if (t.hours > 24 || (t.hours === 24 && t.minutes > 0)) return null;
    return t.hours * 60 + t.minutes;
}

function readTime(h: string | undefined, m: string | undefined, ap: string | undefined): ClockTime | null {
    if (h === undefined) return null;
    return {
        hours: Number(h),
        minutes: m === undefined ? 0 : Number(m),
        meridiem: ap === undefined ? null : (ap.toLowerCase() as 'a' | 'p'),
    };
}

/** One range as [start, end] minutes, end possibly <= start (crossing midnight). */
function parseRange(text: string): [number, number] | null {
    const match = RANGE.exec(text);
    if (!match) return null;
    const start = readTime(match[1], match[2], match[3]);
    const end = readTime(match[4], match[5], match[6]);
    if (!start || !end) return null;
    if ((start.meridiem === null) !== (end.meridiem === null) && start.meridiem !== null) return null;
    // "5:30–10 PM": the start inherits the end's AM/PM.
    const startMin = toMinutes(start, start.meridiem ?? end.meridiem);
    const endMin = toMinutes(end, end.meridiem);
    if (startMin === null || endMin === null || startMin >= 1440) return null;
    return [startMin, endMin];
}

/** Sorts intervals and merges overlapping ones (touching intervals stay separate). */
export function mergeIntervals(intervals: readonly Interval[]): Interval[] {
    const sorted = [...intervals].sort((a, b) => a.start - b.start || a.end - b.end);
    const out: Interval[] = [];
    for (const i of sorted) {
        const last = out[out.length - 1];
        if (last && i.start < last.end) last.end = Math.max(last.end, i.end);
        else out.push({ ...i });
    }
    return out;
}

/** Parses one day's text. Unparseable text yields `unknown` with the original text kept verbatim. */
export function parseDayHours(text: string, language: Language): DayHours | OvernightDayHours {
    const unknown: DayHours = { status: 'unknown', raw: text };
    const normalized = text.replace(/\s+/g, ' ').trim();
    const lower = normalized.toLowerCase();
    const keywords = keywordsFor(language);
    if (keywords.closed.includes(lower)) return { status: 'closed' };
    if (keywords.open24h.includes(lower)) return { status: 'open24h' };
    if (normalized === '') return unknown;

    const parts = normalized.split(',').map((p) => p.trim());
    const ranges: Array<[number, number]> = [];
    for (const part of parts) {
        const range = parseRange(part);
        if (!range) return unknown;
        ranges.push(range);
    }

    const intervals: Interval[] = [];
    const nextDay: Interval[] = [];
    for (const [start, end] of ranges) {
        if (start === end) {
            if (ranges.length === 1) return { status: 'open24h' };
            return unknown;
        }
        if (end === 0) intervals.push({ start, end: 1440 });
        else if (end > start) intervals.push({ start, end });
        else {
            intervals.push({ start, end: 1440 });
            nextDay.push({ start: 0, end });
        }
    }

    const merged = mergeIntervals(intervals);
    if (nextDay.length > 0) return { status: 'overnight', intervals: merged, nextDay: mergeIntervals(nextDay) };
    return { status: 'open', intervals: merged };
}
