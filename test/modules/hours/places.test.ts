import { describe, expect, it } from 'vitest';
import type { Place } from '../../../src/data/types.js';
import { runHours } from '../../../src/modules/hours/index.js';
import type { Coverer, PlaceHours } from '../../../src/modules/hours/schema.js';
import { milano } from '../helpers.js';
import { makePlace } from '../helpers.js';
import { CLOSED, hoursParams, openDay, weekOf } from './helpers.js';

const placeRow = (result: ReturnType<typeof runHours>, id: string) =>
    (result.tables.placeHours as PlaceHours[]).find((r) => r.id === id)!;

describe('hours of every place (US3, research R8)', () => {
    it('weekly hours, completeness, Sunday, late and 24 hours', () => {
        const unknown = { status: 'unknown' as const, raw: '?' };
        const places: Place[] = [
            makePlace({ id: 'day', hours: weekOf(openDay(9, 19), { 6: CLOSED }) }),
            makePlace({
                id: 'late',
                hours: weekOf({ status: 'open', intervals: [{ start: 18 * 60, end: 22 * 60 + 30 }] }),
            }),
            makePlace({ id: 'h24', hours: weekOf(openDay(8, 20), { 0: { status: 'open24h' } }) }),
            makePlace({ id: 'partial', hours: weekOf(openDay(9, 13), { 5: unknown, 6: unknown }) }),
            makePlace({ id: 'none', hours: null }),
        ];
        const result = runHours(places, hoursParams());
        expect(placeRow(result, 'day')).toEqual({
            id: 'day',
            weeklyHours: 60,
            hoursComplete: true,
            sunday: false,
            late: false,
            allDay: false,
            bandsCovered: 0,
        });
        expect(placeRow(result, 'late')).toMatchObject({ weeklyHours: 31.5, sunday: true, late: true });
        expect(placeRow(result, 'h24')).toMatchObject({ weeklyHours: 24 + 6 * 12, allDay: true, late: true });
        expect(placeRow(result, 'partial')).toMatchObject({ weeklyHours: 20, hoursComplete: false, sunday: null });
        expect(placeRow(result, 'none')).toEqual({
            id: 'none',
            weeklyHours: null,
            hoursComplete: false,
            sunday: null,
            late: null,
            allDay: null,
            bandsCovered: 0,
        });
    });

    it('Milano "Farmacia": pharmacies open 24 hours cover every uncovered band and lead the coverers', () => {
        const result = runHours(milano().places, hoursParams({ categories: ['Farmacia'] }));
        const bands = result.tables.bands!.length;
        const coverers = result.tables.coverers as Coverer[];
        const allDay = coverers.filter((c) => c.allDay);
        expect(allDay.length).toBeGreaterThanOrEqual(4);
        expect(allDay.every((c) => c.bandsCovered === bands)).toBe(true);
        expect(coverers.slice(0, allDay.length).every((c) => c.bandsCovered === bands)).toBe(true);
        expect(coverers.length).toBeLessThanOrEqual(50);
        expect(coverers.every((c) => c.bandsCovered >= 1 && Number.isFinite(c.lat) && Number.isFinite(c.lng))).toBe(
            true,
        );
        expect(coverers.every((c) => c.category === 'Farmacia')).toBe(true);
        const sorted = [...coverers].sort((a, b) => b.bandsCovered - a.bandsCovered);
        expect(coverers.map((c) => c.bandsCovered)).toEqual(sorted.map((c) => c.bandsCovered));
    });

    it('has one row per analyzed place for places.json', () => {
        const mi = milano();
        const result = runHours(mi.places, hoursParams());
        expect((result.tables.placeHours as PlaceHours[]).map((r) => r.id)).toEqual(mi.places.map((p) => p.id));
    });
});
