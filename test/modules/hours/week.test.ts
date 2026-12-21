import { describe, expect, it } from 'vitest';
import type { DayHours, WeekHours } from '../../../src/data/types.js';
import { countWeek, isOpen, minutesOpen, shareOf } from '../../../src/modules/hours/week.js';
import { makePlace } from '../helpers.js';

const open = (...intervals: [number, number][]): DayHours => ({
    status: 'open',
    intervals: intervals.map(([start, end]) => ({ start, end })),
});
const week = (day: DayHours, overrides: Record<number, DayHours> = {}): WeekHours =>
    Array.from({ length: 7 }, (_, d) => overrides[d] ?? day);

describe('minutes open per hour (research R1)', () => {
    it('counts an hour when open for at least 30 minutes of it', () => {
        const day = open([19 * 60 + 30, 22 * 60]);
        expect(minutesOpen(day, 19)).toBe(30);
        expect(minutesOpen(day, 21)).toBe(60);
        const p = makePlace({ hours: week(open([9 * 60, 19 * 60 + 30])) });
        expect(isOpen(p, 0, 19)).toBe(true); // closing at 19:30 counts at 19
        const q = makePlace({ hours: week(open([19 * 60 + 31, 23 * 60])) });
        expect(isOpen(q, 0, 19)).toBe(false); // opening after 19:30 does not
        expect(isOpen(q, 0, 20)).toBe(true);
    });

    it('adds split intervals in the same hour', () => {
        expect(minutesOpen(open([12 * 60, 12 * 60 + 20], [12 * 60 + 40, 14 * 60]), 12)).toBe(40);
    });

    it('treats open24h as 60 minutes and closed as 0', () => {
        expect(minutesOpen({ status: 'open24h' }, 3)).toBe(60);
        expect(minutesOpen({ status: 'closed' }, 12)).toBe(0);
        expect(minutesOpen({ status: 'unknown', raw: '?' }, 12)).toBe(0);
    });

    it('reads overnight hours already moved to the next day by spec 001', () => {
        // Saturday 18:00-02:00 is Saturday 18-24 and Sunday 0-2 after parseWeekHours.
        const p = makePlace({ hours: week({ status: 'closed' }, { 5: open([18 * 60, 1440]), 6: open([0, 120]) }) });
        expect(isOpen(p, 5, 23)).toBe(true);
        expect(isOpen(p, 6, 1)).toBe(true);
        expect(isOpen(p, 6, 2)).toBe(false);
    });
});

describe('week count and bases (research R2)', () => {
    it('leaves places without hours and unknown days out of the base', () => {
        const places = [
            makePlace({ hours: week(open([9 * 60, 18 * 60])) }),
            makePlace({ hours: null }),
            makePlace({ hours: week(open([9 * 60, 18 * 60]), { 6: { status: 'unknown', raw: 'Domenica: ?' } }) }),
            makePlace({ hours: week({ status: 'closed' }) }),
        ];
        const c = countWeek(places);
        expect(c.base).toEqual([3, 3, 3, 3, 3, 3, 2]);
        expect(c.open[0]![10]).toBe(2);
        expect(c.open[6]![10]).toBe(1);
        expect(shareOf(c, 6, 10)).toBe(0.5);
        expect(shareOf(c, 0, 3)).toBe(0);
        expect(shareOf(countWeek([makePlace({ hours: null })]), 0, 10)).toBeNull();
    });
});
