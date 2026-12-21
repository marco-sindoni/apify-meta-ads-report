import { describe, expect, it } from 'vitest';
import { formatDate, formatNumber, isIsoDate, MISSING_VALUE, reportLocale } from '../../src/render/format.js';

describe('formatNumber (research R3)', () => {
    it('formats counts with the thousands separator of the locale', () => {
        expect(formatNumber(1250, 'count', 'it-IT')).toBe('1.250');
        expect(formatNumber(1250, 'count', 'en-US')).toBe('1,250');
        expect(formatNumber(12.6, 'count', 'en-US')).toBe('13');
    });
    it('formats shares 0-1 as percentages', () => {
        expect(formatNumber(0.37, 'percent', 'en-US')).toBe('37%');
        expect(formatNumber(0.37, 'percent', 'it-IT')).toMatch(/^37\s?%$/);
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

describe('dates', () => {
    it('writes days and months in the report locale, any other text as it is', () => {
        expect(formatDate('2026-12-14', 'it-IT')).toBe('14 dic 2026');
        expect(formatDate('2026-12-14', 'en-US')).toBe('Dec 14, 2026');
        expect(formatDate('2026-12', 'it-IT')).toBe('dic 2026');
        expect(formatDate('Sale 2026-12-14', 'it-IT')).toBe('Sale 2026-12-14');
        expect(isIsoDate('2026-12')).toBe(true);
        expect(isIsoDate('12/2026')).toBe(false);
    });
});
