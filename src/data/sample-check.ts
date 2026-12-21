import { RawPlaceSchema } from './raw-schema.js';
import { THRESHOLDS } from './thresholds.js';
import type { RejectedResult } from './types.js';

const REQUIRED_FIELDS = 'placeId, title, categoryName, location.lat/lng, permanentlyClosed, temporarilyClosed';

export type SampleCheckResult =
    { ok: true; sampled: number; validRows: number } | { ok: false; rejection: RejectedResult };

export function percent(ratio: number): string {
    return `${Math.round(ratio * 100)}%`;
}

/**
 * Checks the first `sampleSize` rows against the minimum Google Maps schema (FR-001..FR-004).
 * Reads nothing beyond the sample; returns a rejection instead of throwing.
 */
export function checkSample(rows: readonly unknown[]): SampleCheckResult {
    if (rows.length === 0) {
        return {
            ok: false,
            rejection: {
                status: 'rejected',
                reason: 'empty',
                message: `The dataset is empty: it has no rows, and a report needs at least ${THRESHOLDS.minPlaces} open places.`,
                details: { rows: 0, minPlaces: THRESHOLDS.minPlaces },
            },
        };
    }

    const sample = rows.slice(0, THRESHOLDS.sampleSize);
    const sampled = sample.length;
    const validRows = sample.filter((row) => RawPlaceSchema.safeParse(row).success).length;
    const validRatio = validRows / sampled;
    const details = { sampled, validRows, validRatio, minValidRatio: THRESHOLDS.minValidRatio };
    const required = percent(THRESHOLDS.minValidRatio);

    if (validRows === 0) {
        return {
            ok: false,
            rejection: {
                status: 'rejected',
                reason: 'not-google-maps',
                message:
                    `The dataset does not look like Google Maps Scraper (compass) output: 0 of ${sampled} sampled rows ` +
                    `have the required fields (${REQUIRED_FIELDS}); at least ${required} of the sample must be valid places.`,
                details,
            },
        };
    }

    if (validRatio < THRESHOLDS.minValidRatio) {
        return {
            ok: false,
            rejection: {
                status: 'rejected',
                reason: 'too-few-valid-rows',
                message:
                    `Only ${percent(validRatio)} of the sampled rows (${validRows} of ${sampled}) are valid Google Maps places ` +
                    `with the required fields (${REQUIRED_FIELDS}); at least ${required} is required.`,
                details,
            },
        };
    }

    return { ok: true, sampled, validRows };
}
