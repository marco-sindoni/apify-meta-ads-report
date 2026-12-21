import { describe, expect, it } from 'vitest';
import { rankBands } from '../../../src/modules/hours/bands.js';
import type { ScoredSlot } from '../../../src/modules/hours/score.js';
import { decodeWeekband } from '../../../src/modules/weekband.js';

/** 168 slots, all covered, then the listed ones uncovered with the given score. */
function week(uncovered: [day: number, hour: number, score: number][], context = false): ScoredSlot[] {
    const slots: ScoredSlot[] = [];
    for (let day = 0; day < 7; day++) {
        for (let hour = 0; hour < 24; hour++) {
            slots.push({
                day,
                hour,
                offerOpen: 8,
                offerBase: 10,
                offerShare: 0.8,
                contextOpen: context ? 9 : null,
                contextShare: context ? 0.9 : null,
                bestDayShare: 0.8,
                active: true,
                score: 0,
                reasons: [],
            });
        }
    }
    for (const [day, hour, score] of uncovered) {
        Object.assign(slots[day * 24 + hour]!, { score, offerOpen: 2, offerShare: 0.2, reasons: ['dayDrop'] });
    }
    return slots;
}

const hours = (day: number, from: number, to: number, score: number) =>
    Array.from({ length: to - from }, (_, i) => [day, from + i, score] as [number, number, number]);

describe('band merging (research R5)', () => {
    it('joins consecutive hours, then the same hours on consecutive days', () => {
        const bands = rankBands(week([0, 1, 2, 3, 4].flatMap((d) => hours(d, 20, 24, 60))));
        expect(bands).toHaveLength(1);
        expect(bands[0]!.row).toMatchObject({
            rank: 1,
            label: 'Mon-Fri 20-24',
            dayFrom: 0,
            dayTo: 4,
            fromHour: 20,
            toHour: 24,
            slots: 20,
            score: 60,
            openMin: 2,
            base: 10,
            openShare: 0.2,
            bestDayShare: 0.8,
            contextShare: null,
        });
        expect(decodeWeekband(bands[0]!.row.band)).toEqual({ dayFrom: 0, dayTo: 4, fromHour: 20, toHour: 24 });
        expect(bands[0]!.row.reasons).toEqual([
            { code: 'dayDrop', label: expect.any(String), values: { openShare: 0.2, bestDayShare: 0.8 } },
        ]);
    });

    it('keeps a band across midnight as one band', () => {
        const bands = rankBands(week([...hours(5, 22, 24, 50), ...hours(6, 0, 2, 50)]));
        expect(bands.map((b) => b.row.label)).toEqual(['Sat 22-2']);
        expect(bands[0]!.row).toMatchObject({ dayFrom: 5, dayTo: 5, fromHour: 22, toHour: 26, slots: 4 });
    });

    it('does not merge different hours, days that are not consecutive, or Sunday with Monday', () => {
        const bands = rankBands(
            week([
                ...hours(0, 20, 24, 50),
                ...hours(1, 21, 24, 50),
                ...hours(3, 20, 24, 50),
                ...hours(6, 8, 10, 50),
                ...hours(0, 8, 10, 50),
            ]),
        );
        expect(bands.map((b) => b.row.label).sort()).toEqual([
            'Mon 20-24',
            'Mon 8-10',
            'Sun 8-10',
            'Thu 20-24',
            'Tue 21-24',
        ]);
    });

    it('orders by average score, then longer band, then start', () => {
        const bands = rankBands(
            week([
                ...hours(6, 8, 10, 70),
                ...hours(2, 20, 22, 50),
                ...hours(1, 20, 24, 50),
                ...hours(4, 8, 9, 90),
                ...hours(4, 9, 10, 50),
            ]),
        );
        expect(bands.map((b) => `${b.row.rank} ${b.row.label} ${b.row.score}`)).toEqual([
            '1 Fri 8-10 70',
            '2 Sun 8-10 70',
            '3 Tue 20-24 50',
            '4 Wed 20-22 50',
        ]);
    });

    it('nothing uncovered gives no band', () => {
        expect(rankBands(week([]))).toEqual([]);
    });
});
