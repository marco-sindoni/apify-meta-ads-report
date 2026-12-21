import { describe, expect, it } from 'vitest';
import { THRESHOLDS, validateAndNormalize } from '../../src/data/index.js';
import { loadFixture, milanoRows } from './helpers.js';

function malformed(i: number): Record<string, unknown> {
    return { id: `broken-${i}`, caption: 'not a place' };
}

describe('rejection of incompatible datasets (US1)', () => {
    it('rejects an empty dataset', () => {
        const result = validateAndNormalize([]);
        expect(result.status).toBe('rejected');
        if (result.status !== 'rejected') return;
        expect(result.reason).toBe('empty');
        expect(result.message).toMatch(/empty/i);
        expect(result.message).toContain(String(THRESHOLDS.minPlaces));
        expect(result.details.rows).toBe(0);
    });

    it('rejects a dataset of another kind (Instagram-like posts)', () => {
        const result = validateAndNormalize(loadFixture('synthetic/not-google-maps'));
        expect(result.status).toBe('rejected');
        if (result.status !== 'rejected') return;
        expect(result.reason).toBe('not-google-maps');
        expect(result.message).toMatch(/Google Maps Scraper/);
        expect(result.message).toContain('0 of 5');
        expect(result.message).toContain('80%');
        expect(result.details).toMatchObject({ sampled: 5, validRows: 0, minValidRatio: 0.8 });
    });

    it('rejects a sample with 60% valid rows, quoting 60% and 80%', () => {
        const rows = [...milanoRows().slice(0, 30), ...Array.from({ length: 20 }, (_, i) => malformed(i))];
        const result = validateAndNormalize(rows);
        expect(result.status).toBe('rejected');
        if (result.status !== 'rejected') return;
        expect(result.reason).toBe('too-few-valid-rows');
        expect(result.message).toContain('60%');
        expect(result.message).toContain('80%');
        expect(result.message).toContain('30 of 50');
        expect(result.details).toMatchObject({ sampled: 50, validRows: 30, validRatio: 0.6, minValidRatio: 0.8 });
    });

    it('rejects when fewer than 5 open places remain', () => {
        const rows = milanoRows().slice(0, 6);
        rows[0] = { ...rows[0], permanentlyClosed: true };
        rows[1] = { ...rows[1], temporarilyClosed: true };
        rows[2] = { ...rows[2], placeId: rows[3]?.placeId };
        const result = validateAndNormalize(rows);
        expect(result.status).toBe('rejected');
        if (result.status !== 'rejected') return;
        expect(result.reason).toBe('too-few-places');
        expect(result.message).toContain('3 open places');
        expect(result.message).toContain('at least 5');
        expect(result.details).toMatchObject({
            places: 3,
            minPlaces: 5,
            permanentlyClosed: 1,
            temporarilyClosed: 1,
            duplicates: 1,
        });
    });

    it('rejects 4 valid open places', () => {
        const result = validateAndNormalize(milanoRows().slice(0, 4));
        expect(result.status).toBe('rejected');
        if (result.status !== 'rejected') return;
        expect(result.reason).toBe('too-few-places');
        expect(result.message).toContain('4 open places');
    });

    it('accepts the Milano fixture', () => {
        expect(validateAndNormalize(milanoRows()).status).toBe('accepted');
    });

    it('never throws on garbage input', () => {
        const garbage: unknown[] = [null, 42, 'x', [], { location: 'here' }, undefined, true];
        const result = validateAndNormalize(garbage);
        expect(result.status).toBe('rejected');
        if (result.status !== 'rejected') return;
        expect(result.reason).toBe('not-google-maps');
    });
});

describe('sample check reads only the first rows (FR-001)', () => {
    it('does not reject because of malformed rows after the sample', () => {
        const rows: unknown[] = [...milanoRows().slice(0, THRESHOLDS.sampleSize)];
        for (let i = 0; i < 40; i++) rows.push(malformed(i));
        const result = validateAndNormalize(rows);
        expect(result.status).toBe('accepted');
    });

    it('uses the whole dataset as sample when it is smaller than the sample size', () => {
        const rows = [...milanoRows().slice(0, 7), malformed(1), malformed(2), malformed(3)];
        const result = validateAndNormalize(rows);
        expect(result.status).toBe('rejected');
        if (result.status !== 'rejected') return;
        expect(result.reason).toBe('too-few-valid-rows');
        expect(result.details).toMatchObject({ sampled: 10, validRows: 7 });
    });
});
