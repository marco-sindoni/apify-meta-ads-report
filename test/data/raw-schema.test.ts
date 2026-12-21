import { describe, expect, it } from 'vitest';
import { RawPlaceSchema } from '../../src/data/raw-schema.js';
import { milanoRows } from './helpers.js';

describe('raw place schema', () => {
    const rows = milanoRows();

    it('accepts every Milano row', () => {
        for (const row of rows) {
            expect(RawPlaceSchema.safeParse(row).success).toBe(true);
        }
    });

    it('accepts an integer totalScore', () => {
        const row = rows.find((r) => Number.isInteger(r.totalScore));
        expect(row).toBeDefined();
        const parsed = RawPlaceSchema.parse(row);
        expect(parsed.totalScore).toBe(row?.totalScore);
    });

    it('accepts a row without the website key', () => {
        const row = rows.find((r) => !('website' in r));
        expect(row).toBeDefined();
        const parsed = RawPlaceSchema.parse(row);
        expect(parsed.website ?? null).toBeNull();
    });

    it('rejects out-of-range coordinates', () => {
        const row = { ...rows[0], location: { lat: 91, lng: 9 } };
        expect(RawPlaceSchema.safeParse(row).success).toBe(false);
        const row2 = { ...rows[0], location: { lat: 45, lng: -181 } };
        expect(RawPlaceSchema.safeParse(row2).success).toBe(false);
    });

    it('rejects rows missing a required field', () => {
        for (const key of ['placeId', 'title', 'categoryName', 'location', 'permanentlyClosed', 'temporarilyClosed']) {
            const row = { ...rows[0] };
            delete row[key];
            expect(RawPlaceSchema.safeParse(row).success, key).toBe(false);
        }
        expect(RawPlaceSchema.safeParse({ ...rows[0], placeId: '' }).success).toBe(false);
        expect(RawPlaceSchema.safeParse({ ...rows[0], title: '' }).success).toBe(false);
        expect(RawPlaceSchema.safeParse({ ...rows[0], location: { lat: '45', lng: 9 } }).success).toBe(false);
    });

    it('treats an optional field with a wrong type as absent instead of invalidating the row', () => {
        const parsed = RawPlaceSchema.parse({ ...rows[0], website: 42, openingHours: 'always' });
        expect(parsed.website).toBeNull();
        expect(parsed.openingHours).toBeNull();
    });

    it('rejects non-object rows', () => {
        expect(RawPlaceSchema.safeParse(null).success).toBe(false);
        expect(RawPlaceSchema.safeParse('place').success).toBe(false);
    });
});
