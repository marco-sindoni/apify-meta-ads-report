import type { DayHours, Interval, Language, WeekHours } from '../types.js';
import { dayIndex } from './days.js';
import { mergeIntervals, parseDayHours } from './parse-day.js';

export interface HoursEntry {
    day: string;
    hours: string;
}

export interface ParsedWeek {
    week: WeekHours;
    /** Day indexes (0 = Monday) listed more than once; the last occurrence wins. */
    repeatedDays: number[];
}

/** Adds intervals that spilled over midnight from the previous day (data-model.md, Interval transitions). */
function applySpill(day: DayHours, spill: readonly Interval[]): DayHours {
    switch (day.status) {
        case 'closed':
            return { status: 'open', intervals: mergeIntervals(spill) };
        case 'open':
            return { status: 'open', intervals: mergeIntervals([...day.intervals, ...spill]) };
        default:
            return day;
    }
}

/**
 * Turns a list of {day, hours} entries (any order, Italian or English day names) into a Monday-first week.
 * Missing days are `unknown` with empty raw text; entries with unknown day names are ignored.
 */
export function parseWeekHoursDetailed(entries: readonly HoursEntry[], language: Language): ParsedWeek {
    const days: Array<DayHours | null> = Array.from({ length: 7 }, () => null);
    const spills: Interval[][] = Array.from({ length: 7 }, () => []);
    const repeated = new Set<number>();

    for (const entry of entries) {
        const index = dayIndex(entry.day);
        if (index === null) continue;
        if (days[index] !== null) repeated.add(index);
        const parsed = parseDayHours(entry.hours, language);
        if (parsed.status === 'overnight') {
            days[index] = { status: 'open', intervals: parsed.intervals };
            spills[index] = parsed.nextDay;
        } else {
            days[index] = parsed;
            spills[index] = [];
        }
    }

    const week = days.map((d): DayHours => d ?? { status: 'unknown', raw: '' });
    for (let i = 0; i < 7; i++) {
        const spill = spills[i] ?? [];
        if (spill.length === 0) continue;
        const next = (i + 1) % 7;
        week[next] = applySpill(week[next] as DayHours, spill);
    }
    return { week, repeatedDays: [...repeated].sort((a, b) => a - b) };
}

export function parseWeekHours(entries: readonly HoursEntry[], language: Language): WeekHours {
    return parseWeekHoursDetailed(entries, language).week;
}
