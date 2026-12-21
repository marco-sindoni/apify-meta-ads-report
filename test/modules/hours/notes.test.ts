import { describe, expect, it } from 'vitest';
import { runHours } from '../../../src/modules/hours/index.js';
import type { UncoveredBand } from '../../../src/modules/hours/schema.js';
import { makePlace } from '../helpers.js';
import { CLOSED, hoursParams, openDay, weekOf } from './helpers.js';

const many = (n: number, hours: ReturnType<typeof weekOf> | null) =>
    Array.from({ length: n }, () => makePlace({ hours }));
const codes = (r: ReturnType<typeof runHours>) => r.notes.map((n) => n.code);

describe('declared limits (US5, FR-013, FR-014)', () => {
    it('places without hours are left out, not counted as closed: no fake bands', () => {
        const result = runHours([...many(10, weekOf(openDay(9, 19))), ...many(10, null)], hoursParams());
        expect(result.tables.bands).toEqual([]);
        expect(codes(result)).toEqual(['declared-hours', 'no-uncovered', 'no-context', 'hours-missing']);
        expect(result.notes.at(-1)!.message).toMatch(/^10 places/);
        expect(result.metrics.hoursMissing).toBe(10);
    });

    it('fewer than 10 places with hours: no ranking', () => {
        const result = runHours(many(9, weekOf(openDay(9, 19), { 6: CLOSED })), hoursParams());
        expect(result.tables.bands).toEqual([]);
        expect(codes(result)).toEqual(['too-few-places']);
        expect(result.metrics.uncoveredBands).toBe(0);
        expect(result.metrics.topBand).toBe(0);
    });

    it('all open around the clock, or the same hours every day: no uncovered band', () => {
        for (const hours of [weekOf({ status: 'open24h' }), weekOf(openDay(8, 20))]) {
            const result = runHours(many(12, hours), hoursParams());
            expect(result.tables.bands).toEqual([]);
            expect(codes(result)).toContain('no-uncovered');
        }
    });

    it('declared-hours comes with every ranking', () => {
        const result = runHours(
            [...many(6, weekOf(openDay(9, 19), { 6: CLOSED })), ...many(6, weekOf(openDay(9, 19)))],
            hoursParams(),
        );
        expect((result.tables.bands as UncoveredBand[]).map((b) => b.label)).toEqual(['Sun 9-19']);
        expect(codes(result)[0]).toBe('declared-hours');
    });
});
