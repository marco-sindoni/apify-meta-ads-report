/**
 * Thresholds of the validation and normalization phase (spec 001, FR-008/FR-011).
 * Initial values, to be revised on real data: change them here, never in the logic.
 */
export const THRESHOLDS = Object.freeze({
    /** Rows read from the start of the dataset before any other work. */
    sampleSize: 50,
    /** Minimum share of recognizable rows in the sample (error rows of the scraper do not count against it). */
    minValidRatio: 0.8,
    /** Minimum number of distinct, non-political ads left after exclusions. */
    minAds: 3,
    /** Ad texts are cut to this many characters. */
    maxTextLength: 1000,
    /** Minimum field coverage (0-1) for each analysis module to run. */
    modules: Object.freeze({
        messaging: Object.freeze({ text: 0.3 }),
        audience: Object.freeze({ euReach: 0.2, minAdsWithReach: 3 }),
    }),
} as const);

export type Thresholds = typeof THRESHOLDS;
