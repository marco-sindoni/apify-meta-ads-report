import { describe, expect, it } from 'vitest';
import type { Place } from '../../../src/data/types.js';
import { runHours } from '../../../src/modules/hours/index.js';
import { HoursResultSchema, type UncoveredBand, type WeekSlot } from '../../../src/modules/hours/schema.js';
import { milano, newYork } from '../helpers.js';
import { hoursParams } from './helpers.js';

const run = (places: readonly Place[], params: Record<string, unknown> = {}) => runHours(places, hoursParams(params));
const isPharmacy = (p: Place) => [p.category, ...p.categories].some((c) => c.toLowerCase() === 'farmacia');

/** Independent count written for the test: open at least 30 minutes of the hour, readable days only. */
function expectedCell(places: readonly Place[], day: number, hour: number) {
    let open = 0;
    let base = 0;
    for (const p of places) {
        const d = p.hours?.[day];
        if (!d || d.status === 'unknown') continue;
        base++;
        let minutes = 0;
        if (d.status === 'open24h') minutes = 60;
        if (d.status === 'open') {
            for (const i of d.intervals) {
                const from = Math.max(i.start, hour * 60);
                const to = Math.min(i.end, hour * 60 + 60);
                if (to > from) minutes += to - from;
            }
        }
        if (minutes >= 30) open++;
    }
    return { open, base };
}

const labels = (bands: UncoveredBand[]) => bands.map((b) => `${b.label} ${b.score}`);

describe('week table on the real fixtures (US2, SC-001)', () => {
    for (const [name, load, filter, params] of [
        ['Milano, pharmacies', milano, isPharmacy, { categories: ['Farmacia'] }],
        ['New York, all', newYork, () => true, {}],
    ] as const) {
        it(`${name}: every cell matches an independent count; schema valid; deterministic`, () => {
            const places = load().places;
            const result = run(places, params);
            expect(() => HoursResultSchema.parse(result)).not.toThrow();
            const week = result.tables.week as WeekSlot[];
            expect(week).toHaveLength(168);
            week.forEach((cell, i) => {
                expect([cell.day, cell.hour]).toEqual([Math.floor(i / 24), i % 24]);
                const e = expectedCell(places.filter(filter), cell.day, cell.hour);
                expect([cell.offerOpen, cell.offerBase]).toEqual([e.open, e.base]);
            });
            expect(run(places, params)).toEqual(result);
        });
    }

    it('Milano "Farmacia": all 48 pharmacies with hours open on Wednesday at 10, fewer on Sunday at 9', () => {
        const week = run(milano().places, { categories: ['Farmacia'] }).tables.week as WeekSlot[];
        const at = (d: number, h: number) => week[d * 24 + h]!;
        expect(at(2, 10)).toMatchObject({ offerOpen: 48, offerBase: 48, offerShare: 1 });
        expect(at(6, 9).offerOpen).toBeLessThan(30);
        expect(at(2, 21).contextShare).toBeGreaterThan(0.9);
    });

    it('context columns are null outside context mode', () => {
        const week = run(newYork().places).tables.week as WeekSlot[];
        expect(week.every((s) => s.contextOpen === null && s.contextShare === null)).toBe(true);
    });
});

describe('uncovered bands on the real fixtures (US1, SC-003, research R5)', () => {
    it('Milano "Farmacia": weekday evenings first, then Sunday; never at night or on weekday daytime', () => {
        const result = run(milano().places, { categories: ['Farmacia'] });
        const bands = result.tables.bands as UncoveredBand[];
        expect(labels(bands)).toEqual(['Mon-Sat 20-24 67', 'Sun 19-24 64', 'Sun 8-10 55', 'Sat 8-9 47']);
        expect(bands[0]!.reasons.map((r) => r.code)).toEqual(['contextDrop']);
        expect(bands[2]!.reasons.map((r) => r.code)).toEqual(['dayDrop']);
        const week = result.tables.week as WeekSlot[];
        expect(week.filter((s) => s.hour >= 1 && s.hour < 7).every((s) => !s.uncovered)).toBe(true);
        expect(week.filter((s) => s.day < 5 && s.hour >= 9 && s.hour < 19).every((s) => !s.uncovered)).toBe(true);
        expect(result.notes.map((n) => n.code)).toEqual(['declared-hours', 'hours-missing']);
        expect(result.metrics.topBand).toBe(bands[0]!.band);
    });

    it('Milano without categories and New York: day comparison only, with the no-context note', () => {
        const mi = run(milano().places);
        expect(labels(mi.tables.bands as UncoveredBand[])).toEqual(['Sun 8-10 55', 'Sat 8-9 46', 'Sun 19-20 44']);
        expect(mi.notes.map((n) => n.code)).toContain('no-context');
        const ny = run(newYork().places);
        expect(labels(ny.tables.bands as UncoveredBand[])).toEqual([
            'Sun 22-24 61',
            'Mon-Wed 22-24 51',
            'Thu 22-23 45',
        ]);
        expect(ny.notes.map((n) => n.code)).toContain('no-context');
    });

    it('ranking ordered by score, selection with codes only and no place rows', () => {
        const result = run(newYork().places, { categories: ['Steak house'], topK: 2 });
        const bands = result.tables.bands as UncoveredBand[];
        expect(bands.map((b) => b.score)).toEqual([...bands.map((b) => b.score)].sort((a, b) => b - a));
        expect(result.selection).toHaveLength(2);
        expect(result.selection[0]).toEqual({
            rank: 1,
            band: bands[0]!.band,
            label: bands[0]!.label,
            score: bands[0]!.score,
            reasons: bands[0]!.reasons.map((r) => r.code),
            openShare: bands[0]!.openShare,
            bestDayShare: bands[0]!.bestDayShare,
            contextShare: bands[0]!.contextShare,
        });
    });
});
