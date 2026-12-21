import type { DayHours, Place } from '../../data/types.js';
import { HOURS } from './config.js';

export const DAYS = 7;
export const HOURS_PER_DAY = 24;

/** Minutes of [hour, hour + 1) in which the place is open that day (research R1). */
export function minutesOpen(day: DayHours, hour: number): number {
    if (day.status === 'open24h') return 60;
    if (day.status !== 'open') return 0;
    const from = hour * 60;
    const to = from + 60;
    let minutes = 0;
    for (const i of day.intervals) minutes += Math.max(0, Math.min(i.end, to) - Math.max(i.start, from));
    return Math.min(60, minutes);
}

/** True when the day of the place is readable (not missing, not unknown). */
export const knownDay = (p: Place, day: number): boolean => p.hours !== null && p.hours[day]!.status !== 'unknown';

/** Open for most of the hour (OPEN_MINUTES); false when the day is not readable. */
export function isOpen(p: Place, day: number, hour: number): boolean {
    if (!knownDay(p, day)) return false;
    return minutesOpen(p.hours![day]!, hour) >= HOURS.OPEN_MINUTES;
}

/** Open places and bases of a group, per day and hour (research R2). */
export interface WeekCount {
    /** open[day][hour] */
    open: number[][];
    /** base[day]: places of the group with a readable day. */
    base: number[];
}

export function countWeek(places: readonly Place[]): WeekCount {
    const open = Array.from({ length: DAYS }, () => new Array<number>(HOURS_PER_DAY).fill(0));
    const base = new Array<number>(DAYS).fill(0);
    for (const p of places) {
        for (let d = 0; d < DAYS; d++) {
            if (!knownDay(p, d)) continue;
            base[d]! += 1;
            const day = p.hours![d]!;
            for (let h = 0; h < HOURS_PER_DAY; h++) {
                if (minutesOpen(day, h) >= HOURS.OPEN_MINUTES) open[d]![h]! += 1;
            }
        }
    }
    return { open, base };
}

/** Share open in a slot, null when nobody of the group is readable that day. */
export function shareOf(count: WeekCount, day: number, hour: number): number | null {
    const base = count.base[day]!;
    return base > 0 ? count.open[day]![hour]! / base : null;
}
