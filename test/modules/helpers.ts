import { validateAndNormalize } from '../../src/data/index.js';
import {
    COVERAGE_FIELDS,
    type AcceptedResult,
    type CoverageField,
    type DatasetProfile,
    type Place,
    type QualityReport,
    type WeekHours,
} from '../../src/data/types.js';
import { LeadsParamsSchema, type LeadsParams } from '../../src/modules/leads/params.js';
import { milanoRows, newYorkRows } from '../data/helpers.js';

export function accepted(rows: unknown[]): AcceptedResult {
    const result = validateAndNormalize(rows);
    if (result.status !== 'accepted') throw new Error(`fixture rejected: ${result.message}`);
    return result;
}

export const milano = (): AcceptedResult => accepted(milanoRows());
export const newYork = (): AcceptedResult => accepted(newYorkRows());

const OPEN_WEEK: WeekHours = Array.from({ length: 7 }, () => ({
    status: 'open' as const,
    intervals: [{ start: 540, end: 1140 }],
}));

let counter = 0;

/** A complete place with no gaps; override what the test needs. */
export function makePlace(overrides: Partial<Place> = {}): Place {
    counter += 1;
    return {
        id: `place-${counter}`,
        name: `Place ${counter}`,
        category: 'Restaurant',
        categories: ['Restaurant'],
        location: { lat: 45.46, lng: 9.19 },
        rating: 4.6,
        reviewsCount: 200,
        reviewsDistribution: [1, 2, 3, 4, 190],
        website: 'https://example.com',
        phone: '+39 02 1234567',
        unclaimed: false,
        hours: OPEN_WEEK,
        serviceHours: {},
        attributes: {},
        hasReviewTexts: false,
        address: null,
        mapsUrl: null,
        postalCode: null,
        neighborhood: null,
        ...overrides,
    };
}

export function fullProfile(overrides: Partial<Record<CoverageField, number>> = {}): DatasetProfile {
    const coverage = Object.fromEntries(COVERAGE_FIELDS.map((f) => [f, 1])) as Record<CoverageField, number>;
    return { language: 'en', placeCount: 10, coverage: { ...coverage, ...overrides } };
}

export const params = (raw: Partial<LeadsParams> = {}): LeadsParams => LeadsParamsSchema.parse(raw);

/** A quality report where every module is available, for catalog tests on synthetic places. */
export function qualityFor(profile: DatasetProfile, leadsAvailable = true, reason?: string): QualityReport {
    const ok = { available: true };
    return {
        rowsRead: profile.placeCount,
        rowsValid: profile.placeCount,
        rowsInvalid: 0,
        excluded: { permanentlyClosed: 0, temporarilyClosed: 0, duplicates: 0 },
        truncatedByLimit: 0,
        profile,
        modules: {
            density: ok,
            leads: leadsAvailable ? ok : { available: false, ...(reason ? { reason } : {}) },
            hours: ok,
            quality: ok,
            reviewThemes: ok,
            explore: ok,
        },
        hoursWarnings: { placesWithUnknownDays: 0, placesWithRepeatedDays: 0, unknownSamples: [] },
    };
}
