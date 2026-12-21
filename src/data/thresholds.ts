/**
 * All thresholds of the validation and normalization phase (spec 001, FR-001/FR-003/FR-006).
 * Initial values, to be revised on real data after launch: change them here, never in the logic.
 */
export const THRESHOLDS = Object.freeze({
    /** Rows read from the start of the dataset before any other work (FR-001). */
    sampleSize: 50,
    /** Minimum share of valid rows in the sample (FR-003). */
    minValidRatio: 0.8,
    /** Minimum number of open, distinct places left after exclusions (FR-003). */
    minPlaces: 5,
    /** Maximum number of unparsed opening-hours texts kept as examples in the quality report. */
    maxUnknownSamples: 10,
    /** Minimum field coverage (0-1) for each analysis module to run (FR-006). */
    modules: Object.freeze({
        density: Object.freeze({ location: 0.9 }),
        leads: Object.freeze({ reviewsCount: 0.6, minPlacesWithWebsite: 1 }),
        hours: Object.freeze({ hoursParsed: 0.5 }),
        quality: Object.freeze({ reviewsDistribution: 0.6 }),
        reviewThemes: Object.freeze({ minPlacesWithReviewTexts: 1 }),
    }),
} as const);

export type Thresholds = typeof THRESHOLDS;
