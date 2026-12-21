import { describe, expect, it } from 'vitest';
import { decodeWeekband, encodeWeekband, weekbandLabel } from '../../src/modules/weekband.js';
import { formatNumber, MISSING_VALUE, reportLocale } from '../../src/render/format.js';

describe('formatNumber (research R3)', () => {
    it('formats counts with the thousands separator of the locale', () => {
        expect(formatNumber(1250, 'count', 'it-IT')).toBe('1.250');
        expect(formatNumber(1250, 'count', 'en-US')).toBe('1,250');
        expect(formatNumber(12.6, 'count', 'en-US')).toBe('13');
    });
    it('formats ratings with one decimal', () => {
        expect(formatNumber(4.25, 'rating', 'it-IT')).toBe('4,3');
        expect(formatNumber(4.25, 'rating', 'en-US')).toBe('4.3');
        expect(formatNumber(4, 'rating', 'en-US')).toBe('4.0');
    });
    it('formats scores as integers', () => {
        expect(formatNumber(87.4, 'score', 'it-IT')).toBe('87');
    });
    it('formats shares 0-1 as percentages', () => {
        expect(formatNumber(0.37, 'percent', 'en-US')).toBe('37%');
        expect(formatNumber(0.37, 'percent', 'it-IT')).toMatch(/^37\s?%$/);
    });
    it('formats coordinates with five decimals and no grouping', () => {
        expect(formatNumber(45.4642035, 'coordinate', 'it-IT')).toBe('45,46420');
        expect(formatNumber(-73.98765432, 'coordinate', 'en-US')).toBe('-73.98765');
    });
    it('defaults to decimal with at most two digits', () => {
        expect(formatNumber(3.14159, undefined, 'en-US')).toBe('3.14');
        expect(formatNumber(1234.5, 'decimal', 'it-IT')).toBe('1.234,5');
    });
    it('shows a dash for missing values', () => {
        for (const v of [null, undefined, Number.NaN, Infinity, '12', {}]) {
            expect(formatNumber(v, 'count', 'en-US')).toBe(MISSING_VALUE);
        }
    });
});

describe('reportLocale (data-model.md ReportLocale)', () => {
    it('maps Italian and English to their number locales and texts', () => {
        expect(reportLocale('it')).toEqual({ language: 'it', numberLocale: 'it-IT', texts: 'it' });
        expect(reportLocale('it-CH').texts).toBe('it');
        expect(reportLocale('en')).toEqual({ language: 'en', numberLocale: 'en-US', texts: 'en' });
    });
    it('uses other supported languages for numbers with English texts', () => {
        const de = reportLocale('de');
        expect(de.texts).toBe('en');
        expect(formatNumber(1250.5, 'decimal', de.numberLocale)).toBe('1.250,5');
    });
    it('falls back to en-US for unknown or invalid tags', () => {
        expect(reportLocale('zz-invalid-tag-$').numberLocale).toBe('en-US');
        expect(reportLocale('').numberLocale).toBe('en-US');
    });
});

describe('time formats (spec 008, research R6)', () => {
    const band = (dayFrom: number, dayTo: number, fromHour: number, toHour: number) =>
        encodeWeekband({ dayFrom, dayTo, fromHour, toHour });

    it('names days from Monday', () => {
        expect([0, 4, 6].map((d) => formatNumber(d, 'weekday', 'it-IT'))).toEqual(['lun', 'ven', 'dom']);
        expect([0, 4, 6].map((d) => formatNumber(d, 'weekday', 'en-US'))).toEqual(['Mon', 'Fri', 'Sun']);
    });
    it('writes hours on the clock of the locale, 24 and past midnight included', () => {
        expect([0, 8, 20, 24, 26].map((h) => formatNumber(h, 'hour', 'it-IT'))).toEqual(['0', '8', '20', '24', '2']);
        expect([0, 8, 20, 24, 26].map((h) => formatNumber(h, 'hour', 'en-US'))).toEqual([
            '12 AM',
            '8 AM',
            '8 PM',
            '12 AM',
            '2 AM',
        ]);
    });
    it('writes time bands with one or more days', () => {
        expect(formatNumber(band(0, 4, 20, 24), 'weekband', 'it-IT')).toBe('lun–ven 20–24');
        expect(formatNumber(band(6, 6, 8, 10), 'weekband', 'it-IT')).toBe('dom 8–10');
        expect(formatNumber(band(5, 5, 22, 26), 'weekband', 'it-IT')).toBe('sab 22–2');
        expect(formatNumber(band(0, 4, 20, 24), 'weekband', 'en-US')).toBe('Mon–Fri 8 PM–12 AM');
    });
    it('encodes and decodes bands, with a fixed English label', () => {
        const b = { dayFrom: 1, dayTo: 3, fromHour: 22, toHour: 26 };
        expect(decodeWeekband(encodeWeekband(b))).toEqual(b);
        expect(weekbandLabel(b)).toBe('Tue-Thu 22-2');
        expect(() => encodeWeekband({ dayFrom: 3, dayTo: 1, fromHour: 8, toHour: 9 })).toThrow();
    });
    it('shows a dash for invalid values', () => {
        for (const v of [7, -1, 1.5]) expect(formatNumber(v, 'weekday', 'it-IT')).toBe(MISSING_VALUE);
        for (const v of [31, -1, 8.5]) expect(formatNumber(v, 'hour', 'en-US')).toBe(MISSING_VALUE);
        // Days reversed, hours reversed, hour past 30, not an integer.
        for (const v of [4_002_024, 42_420, 42_031, 42_024.5, -1]) {
            expect(formatNumber(v, 'weekband', 'it-IT')).toBe(MISSING_VALUE);
        }
    });
});
