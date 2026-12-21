import { describe, expect, it } from 'vitest';
import { validateAndNormalize } from '../../src/data/index.js';
import { PlaceSchema, type AcceptedResult, type Place } from '../../src/data/types.js';
import { milanoRows } from './helpers.js';

const h = (hh: number, mm = 0) => hh * 60 + mm;

describe('Milano normalization (US2, SC-003)', () => {
    const rows = milanoRows();
    const result = validateAndNormalize(rows);

    it('is accepted with 100 places in input order', () => {
        expect(result.status).toBe('accepted');
        const { places } = result as AcceptedResult;
        expect(places).toHaveLength(100);
        expect(places.map((p) => p.id)).toEqual(rows.map((r) => r.placeId));
    });

    const places = (result as AcceptedResult).places ?? [];
    const byId = new Map<string, Place>(places.map((p) => [p.id, p]));

    it('produces places that satisfy the Place schema with all required fields set', () => {
        for (const p of places) {
            expect(PlaceSchema.safeParse(p).success).toBe(true);
            expect(p.id).not.toBe('');
            expect(p.name).not.toBe('');
            expect(typeof p.category).toBe('string');
            expect(Number.isFinite(p.location.lat)).toBe(true);
            expect(Number.isFinite(p.location.lng)).toBe(true);
        }
    });

    it('maps every field of the first row', () => {
        const r = rows[0] as Record<string, unknown>;
        const p = places[0] as Place;
        expect(p.id).toBe(r.placeId);
        expect(p.name).toBe(r.title);
        expect(p.category).toBe(r.categoryName);
        expect(p.categories).toEqual(r.categories);
        expect(p.location).toEqual(r.location);
        expect(p.rating).toBe(4.8);
        expect(p.reviewsCount).toBe(23);
        expect(p.reviewsDistribution).toEqual([1, 0, 0, 0, 22]);
        expect(p.website).toBe(r.website);
        expect(p.phone).toBe(r.phone);
        expect(p.unclaimed).toBe(false);
        expect(p.hasReviewTexts).toBe(false);
        expect(p.serviceHours).toEqual({});
        // "10 to 15, 18 to 00" every day
        for (const day of p.hours ?? []) {
            expect(day).toEqual({
                status: 'open',
                intervals: [
                    { start: h(10), end: h(15) },
                    { start: h(18), end: 1440 },
                ],
            });
        }
        expect(p.hours).toHaveLength(7);
    });

    it('sets website to null for the 10 rows without it', () => {
        const without = rows.filter((r) => !('website' in r)).map((r) => r.placeId as string);
        expect(without).toHaveLength(10);
        for (const id of without) expect(byId.get(id)?.website).toBeNull();
        expect(places.filter((p) => p.website === null)).toHaveLength(10);
    });

    it('sets phone to null when it is empty', () => {
        const empty = rows.filter((r) => !r.phone).map((r) => r.placeId as string);
        expect(empty).toHaveLength(1);
        expect(byId.get(empty[0] as string)?.phone).toBeNull();
    });

    it('marks the 2 unclaimed listings', () => {
        expect(places.filter((p) => p.unclaimed === true)).toHaveLength(2);
        expect(places.filter((p) => p.unclaimed === false)).toHaveLength(98);
    });

    it('keeps the review distribution as 5 numbers', () => {
        for (const p of places) {
            expect(p.reviewsDistribution).toHaveLength(5);
            const r = rows.find((x) => x.placeId === p.id) as { reviewsDistribution: Record<string, number> };
            const d = r.reviewsDistribution;
            expect(p.reviewsDistribution).toEqual([d.oneStar, d.twoStar, d.threeStar, d.fourStar, d.fiveStar]);
        }
    });

    it('keeps an integer rating', () => {
        const ints = places.filter((p) => p.rating !== null && Number.isInteger(p.rating));
        expect(ints).toHaveLength(7);
    });

    it('sets hours to null when opening hours are empty', () => {
        expect(places.filter((p) => p.hours === null)).toHaveLength(2);
        expect(places.filter((p) => p.hours?.some((d) => d.status === 'unknown'))).toHaveLength(0);
    });

    it('keeps service hours per service name', () => {
        const withService = rows.filter((r) => r.additionalOpeningHours);
        expect(withService).toHaveLength(6);
        for (const r of withService) {
            const p = byId.get(r.placeId as string) as Place;
            expect(Object.keys(p.serviceHours).sort()).toEqual(
                Object.keys(r.additionalOpeningHours as Record<string, unknown>).sort(),
            );
        }
        const dalRe = byId.get(rows[10]?.placeId as string) as Place;
        expect(dalRe.serviceHours.Pranzo?.[0]).toEqual({ status: 'open', intervals: [{ start: h(12), end: h(14) }] });
        expect(dalRe.serviceHours.Cena?.[0]).toEqual({ status: 'open', intervals: [{ start: h(19), end: h(22) }] });
        expect(dalRe.serviceHours.Pranzo?.[6]).toEqual({ status: 'closed' });
    });

    it('flattens additional info per section', () => {
        const r = rows.find((x) => x.additionalInfo) as { placeId: string; additionalInfo: Record<string, object[]> };
        const p = byId.get(r.placeId) as Place;
        for (const [section, list] of Object.entries(r.additionalInfo)) {
            expect(p.attributes[section]).toEqual(Object.assign({}, ...list));
        }
        expect(places.filter((p) => Object.keys(p.attributes).length === 0)).toHaveLength(2);
    });
});
