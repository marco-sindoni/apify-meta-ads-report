import { describe, expect, it } from 'vitest';
import { THRESHOLDS, validateAndNormalize } from '../../src/data/index.js';
import { QualityReportSchema, type AcceptedResult } from '../../src/data/types.js';
import { loadFixture, milanoRows } from './helpers.js';

type Row = Record<string, unknown>;

function quality(rows: unknown[]) {
    const result = validateAndNormalize(rows);
    if (result.status !== 'accepted') throw new Error(result.message);
    return (result as AcceptedResult).quality;
}

/** Independent re-implementation of the minimum row check, written directly against the JSON. */
function isValidRow(r: Row): boolean {
    const loc = r.location as { lat?: unknown; lng?: unknown } | undefined;
    return (
        typeof r.placeId === 'string' &&
        r.placeId !== '' &&
        typeof r.title === 'string' &&
        r.title !== '' &&
        typeof r.categoryName === 'string' &&
        typeof loc?.lat === 'number' &&
        typeof loc.lng === 'number' &&
        Math.abs(loc.lat) <= 90 &&
        Math.abs(loc.lng) <= 180 &&
        typeof r.permanentlyClosed === 'boolean' &&
        typeof r.temporarilyClosed === 'boolean'
    );
}

/** Counts computed from the raw file only, without the code under test. */
function independentCounts(rows: Row[]) {
    const valid = rows.filter(isValidRow);
    const perm = valid.filter((r) => r.permanentlyClosed === true);
    const temp = valid.filter((r) => r.permanentlyClosed !== true && r.temporarilyClosed === true);
    const open = valid.filter((r) => r.permanentlyClosed !== true && r.temporarilyClosed !== true);
    const seen = new Set<string>();
    const places: Row[] = [];
    for (const r of open) {
        if (seen.has(r.placeId as string)) continue;
        seen.add(r.placeId as string);
        places.push(r);
    }
    const share = (f: (r: Row) => boolean) => places.filter(f).length / places.length;
    return {
        rowsRead: rows.length,
        rowsValid: valid.length,
        rowsInvalid: rows.length - valid.length,
        excluded: {
            permanentlyClosed: perm.length,
            temporarilyClosed: temp.length,
            duplicates: open.length - places.length,
        },
        placeCount: places.length,
        coverage: {
            location: 1,
            rating: share((r) => typeof r.totalScore === 'number'),
            reviewsCount: share((r) => typeof r.reviewsCount === 'number'),
            reviewsDistribution: share(
                (r) => typeof r.reviewsDistribution === 'object' && r.reviewsDistribution !== null,
            ),
            website: share((r) => typeof r.website === 'string' && r.website !== ''),
            phone: share((r) => typeof r.phone === 'string' && r.phone !== ''),
            unclaimed: share((r) => typeof r.claimThisBusiness === 'boolean'),
            hours: share((r) => Array.isArray(r.openingHours) && r.openingHours.length > 0),
            attributes: share((r) => typeof r.additionalInfo === 'object' && r.additionalInfo !== null),
            reviewTexts: share((r) => Array.isArray(r.reviews) && r.reviews.some((x) => x?.text)),
        },
    };
}

describe('quality report (US4, SC-003)', () => {
    it('Milano: matches counts computed independently from the file', () => {
        const rows = milanoRows();
        const q = quality(rows);
        const expected = independentCounts(rows);
        expect(QualityReportSchema.safeParse(q).success).toBe(true);
        expect(q.rowsRead).toBe(expected.rowsRead);
        expect(q.rowsValid).toBe(expected.rowsValid);
        expect(q.rowsInvalid).toBe(expected.rowsInvalid);
        expect(q.excluded).toEqual(expected.excluded);
        expect(q.truncatedByLimit).toBe(0);
        expect(q.profile.placeCount).toBe(expected.placeCount);
        for (const [field, value] of Object.entries(expected.coverage)) {
            expect(q.profile.coverage[field as keyof typeof q.profile.coverage], field).toBeCloseTo(value, 10);
        }
    });

    it('Milano: the figures of the spec (100 read, 100 valid, 0 excluded, website 90%, hours 98%)', () => {
        const q = quality(milanoRows());
        expect(q.rowsRead).toBe(100);
        expect(q.rowsValid).toBe(100);
        expect(q.rowsInvalid).toBe(0);
        expect(q.excluded).toEqual({ permanentlyClosed: 0, temporarilyClosed: 0, duplicates: 0 });
        expect(q.profile.coverage.website).toBe(0.9);
        expect(q.profile.coverage.hours).toBe(0.98);
        expect(q.profile.coverage.hoursParsed).toBe(0.98);
        expect(q.profile.language).toBe('it');
        expect(q.hoursWarnings).toEqual({ placesWithUnknownDays: 0, placesWithRepeatedDays: 0, unknownSamples: [] });
        expect(q.modules.reviewThemes.available).toBe(false);
    });

    it('edge cases: matches counts computed independently and reports unparsed hours', () => {
        const rows = loadFixture('synthetic/edge-cases');
        const q = quality(rows);
        const expected = independentCounts(rows);
        expect(q.rowsRead).toBe(expected.rowsRead);
        expect(q.rowsValid).toBe(expected.rowsValid);
        expect(q.rowsInvalid).toBe(expected.rowsInvalid);
        expect(q.excluded).toEqual(expected.excluded);
        expect(q.profile.placeCount).toBe(expected.placeCount);
        for (const [field, value] of Object.entries(expected.coverage)) {
            expect(q.profile.coverage[field as keyof typeof q.profile.coverage], field).toBeCloseTo(value, 10);
        }
        expect(q.hoursWarnings.placesWithUnknownDays).toBe(1);
        expect(q.hoursWarnings.unknownSamples).toEqual(['Su prenotazione']);
        expect(q.profile.coverage.hoursParsed).toBeCloseTo(expected.coverage.hours - 1 / expected.placeCount, 10);
    });

    it(`caps unknown samples at ${THRESHOLDS.maxUnknownSamples} and counts every place`, () => {
        const rows = milanoRows().map((r, i) => {
            if (i >= 15) return r;
            const hours = (r.openingHours as Array<{ day: string; hours: string }>).map((e) => ({ ...e }));
            if (hours[0]) hours[0].hours = `Su appuntamento ${i}`;
            return { ...r, openingHours: hours.length ? hours : [{ day: 'lunedì', hours: `Su appuntamento ${i}` }] };
        });
        const q = quality(rows);
        expect(q.hoursWarnings.placesWithUnknownDays).toBe(15);
        expect(q.hoursWarnings.unknownSamples).toHaveLength(THRESHOLDS.maxUnknownSamples);
        expect(q.hoursWarnings.unknownSamples[0]).toBe('Su appuntamento 0');
    });

    it('counts places with a repeated day', () => {
        const rows = milanoRows().map((r, i) =>
            i < 3 ? { ...r, openingHours: [...(r.openingHours as object[]), { day: 'lunedì', hours: 'Chiuso' }] } : r,
        );
        expect(quality(rows).hoursWarnings.placesWithRepeatedDays).toBe(3);
    });
});
