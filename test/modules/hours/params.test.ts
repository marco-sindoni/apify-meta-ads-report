import { describe, expect, it } from 'vitest';
import { createCatalog, createResultStore } from '../../../src/modules/index.js';
import { runHours } from '../../../src/modules/hours/index.js';
import type { UncoveredBand, WeekSlot } from '../../../src/modules/hours/schema.js';
import { milano } from '../helpers.js';
import { hoursParams } from './helpers.js';

const mi = milano();

describe('hours settings (US4, data-model.md HoursParams)', () => {
    it('{} is valid with the defaults', () => {
        expect(hoursParams()).toEqual({ categories: [], days: [], fromHour: 0, toHour: 24, topK: 5 });
    });

    it('matches categories on primary or additional category, case-insensitive', () => {
        const result = runHours(mi.places, hoursParams({ categories: ['FARMACIA'] }));
        expect(result.metrics.offerPlaces).toBe(50);
        expect(result.notes.map((n) => n.code)).not.toContain('no-context');
    });

    it('days and hours restrict only the ranking, with the filtered note', () => {
        const full = runHours(mi.places, hoursParams({ categories: ['Farmacia'] }));
        const evening = runHours(mi.places, hoursParams({ categories: ['Farmacia'], fromHour: 20, toHour: 24 }));
        const bands = evening.tables.bands as UncoveredBand[];
        expect(bands.length).toBeGreaterThan(0);
        expect(bands.every((b) => b.fromHour >= 20)).toBe(true);
        const week = evening.tables.week as WeekSlot[];
        expect(week.map((s) => [s.offerOpen, s.offerShare])).toEqual(
            (full.tables.week as WeekSlot[]).map((s) => [s.offerOpen, s.offerShare]),
        );
        expect(week.filter((s) => s.hour < 20).every((s) => s.score === null)).toBe(true);
        expect(evening.notes.map((n) => n.code)).toContain('filtered');
        const sunday = runHours(mi.places, hoursParams({ categories: ['Farmacia'], days: [6] }));
        expect((sunday.tables.bands as UncoveredBand[]).every((b) => b.dayFrom === 6 && b.dayTo === 6)).toBe(true);
    });

    it('the catalog refuses settings out of range, with the allowed values', () => {
        const catalog = createCatalog();
        for (const params of [
            { fromHour: 20, toHour: 20 },
            { fromHour: 22, toHour: 8 },
            { toHour: 25 },
            { days: [7] },
            { days: [1, 1] },
            { weekend: true },
        ]) {
            const refusal = catalog.check({ module: 'hours', params }, mi.quality, createResultStore());
            expect(refusal, JSON.stringify(params)).toEqual(expect.objectContaining({ code: 'invalid-params' }));
            expect(refusal?.message).toMatch(/fromHour/);
        }
    });

    it('no place with the requested categories gives no ranking and a note', () => {
        const result = runHours(mi.places, hoursParams({ categories: ['Palestra'] }));
        expect(result.tables.bands).toEqual([]);
        expect(result.notes.map((n) => n.code)).toEqual(['no-matching-category', 'hours-missing']);
        expect((result.tables.week as WeekSlot[]).every((s) => s.score === null && s.offerBase === 0)).toBe(true);
    });
});

describe('analysed hours as placeholders (008 real runs)', () => {
    it('exposes the window as hour metrics, so texts never write clock times', () => {
        const result = runHours(mi.places, hoursParams({ fromHour: 22 }));
        expect(result.metrics.windowStart).toBe(22);
        expect(result.metrics.windowEnd).toBe(24);
        const metrics = createCatalog().declaration('hours').metrics;
        expect(metrics.find((m) => m.name === 'windowStart')?.format).toBe('hour');
        expect(metrics.find((m) => m.name === 'windowEnd')?.format).toBe('hour');
    });

    it('describes metrics without digits, which the LLM would copy into texts', () => {
        for (const m of createCatalog().declaration('hours').metrics) expect(m.description).not.toMatch(/\d/);
    });
});
