import { describe, expect, it } from 'vitest';
import { HOURS } from '../../../src/modules/hours/config.js';
import { scoreWeek } from '../../../src/modules/hours/score.js';
import { countWeek } from '../../../src/modules/hours/week.js';
import { makePlace } from '../helpers.js';
import { CLOSED, openDay, weekOf } from './helpers.js';

const places = (n: number, hours: ReturnType<typeof weekOf>) => Array.from({ length: n }, () => makePlace({ hours }));
const all = { days: [], fromHour: 0, toHour: 24 };

describe('active slots and score (research R3, R4)', () => {
    it('a weekday-only category: Sunday daytime drops against other days (dayDrop), night is never active', () => {
        const offer = countWeek([
            ...places(6, weekOf(openDay(9, 19), { 6: CLOSED })),
            ...places(4, weekOf(openDay(9, 19))),
        ]);
        const slots = scoreWeek(offer, { context: null, ...all });
        const sunday10 = slots[6 * 24 + 10]!;
        expect(sunday10).toMatchObject({
            active: true,
            bestDayShare: 1,
            offerShare: 0.4,
            score: 60,
            reasons: ['dayDrop'],
        });
        expect(slots[0 * 24 + 10]).toMatchObject({ score: 0, reasons: [] });
        expect(slots[0 * 24 + 3]).toMatchObject({ active: false, score: null });
    });

    it('a category closed in the evening while the context is open: contextDrop', () => {
        const offer = countWeek(places(10, weekOf(openDay(9, 19))));
        const context = countWeek(places(10, weekOf(openDay(12, 23))));
        const slots = scoreWeek(offer, { context, ...all });
        // 21: no offer place open on any day, context fully open → active through the context, score 100.
        expect(slots[2 * 24 + 21]).toMatchObject({
            active: true,
            bestDayShare: 0,
            score: 100,
            reasons: ['contextDrop'],
        });
        // Morning: offer open, context closed → no signal.
        expect(slots[2 * 24 + 10]).toMatchObject({ score: 0 });
    });

    it('the score is the strongest weighted signal; the threshold is 40', () => {
        expect(HOURS.WEIGHTS).toEqual({ day: 1, context: 1 });
        expect(HOURS.UNCOVERED_MIN).toBe(40);
        const offer = countWeek([
            ...places(7, weekOf(openDay(9, 23), { 6: openDay(9, 19) })),
            ...places(3, weekOf(openDay(9, 19))),
        ]);
        const context = countWeek(places(10, weekOf(openDay(9, 23))));
        const slots = scoreWeek(offer, { context, ...all });
        // Sunday 21: offer 0 of 10, best day 7 of 10 → day 1; context 1 → context 1.
        expect(slots[6 * 24 + 21]).toMatchObject({ score: 100, reasons: ['dayDrop', 'contextDrop'] });
        // Monday 21: offer 0.7, best day 0.7, context 1 → day 0, context 0.3 → 30, not uncovered.
        expect(slots[0 * 24 + 21]).toMatchObject({ score: 30, reasons: [] });
    });

    it('a day with no readable hours is never scored', () => {
        const unknown = { status: 'unknown' as const, raw: '?' };
        const offer = countWeek(places(10, weekOf(openDay(9, 19), { 6: unknown })));
        const slots = scoreWeek(offer, { context: null, ...all });
        expect(slots[6 * 24 + 10]).toMatchObject({ offerShare: null, score: null });
    });

    it('days and hours outside the requested ones are not scored', () => {
        const offer = countWeek(places(10, weekOf(openDay(9, 19), { 6: CLOSED })));
        const slots = scoreWeek(offer, { context: null, days: [5], fromHour: 9, toHour: 12 });
        expect(slots[6 * 24 + 10]!.score).toBeNull();
        expect(slots[5 * 24 + 10]!.score).toBe(0);
        expect(slots[5 * 24 + 13]!.score).toBeNull();
    });
});
