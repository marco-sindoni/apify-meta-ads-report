import { isErrorRow, rowFormat, type RawFormat } from './raw-schema.js';
import { THRESHOLDS } from './thresholds.js';
import type { RejectedResult } from './types.js';

const REQUIRED_FIELDS =
    'ad id, page id, page name, start date and snapshot (curious_coder/facebook-ads-library-scraper or apify/facebook-ads-scraper output)';

export type SampleCheckResult =
    | { ok: true; sampled: number; validRows: number; format: RawFormat }
    | { ok: false; rejection: RejectedResult };

export function percent(ratio: number): string {
    return `${Math.round(ratio * 100)}%`;
}

/**
 * Checks the first `sampleSize` rows against the minimum schema of the supported scrapers (FR-008).
 * Error rows of the scraper (a private page) are left out of the ratio. Never throws.
 */
export function checkSample(rows: readonly unknown[]): SampleCheckResult {
    if (rows.length === 0) {
        return {
            ok: false,
            rejection: {
                status: 'rejected',
                reason: 'empty',
                message: `The dataset is empty: it has no rows, and a report needs at least ${THRESHOLDS.minAds} ads.`,
                details: { rows: 0, minAds: THRESHOLDS.minAds },
            },
        };
    }

    const sample = rows.slice(0, THRESHOLDS.sampleSize).filter((row) => !isErrorRow(row));
    const sampled = sample.length;
    const formats = sample.map(rowFormat);
    const curious = formats.filter((f) => f === 'curious_coder').length;
    const apify = formats.filter((f) => f === 'apify').length;
    const validRows = Math.max(curious, apify);
    const format: RawFormat = curious >= apify ? 'curious_coder' : 'apify';
    const validRatio = sampled === 0 ? 0 : validRows / sampled;
    const details = { sampled, validRows, validRatio, minValidRatio: THRESHOLDS.minValidRatio };
    const required = percent(THRESHOLDS.minValidRatio);

    if (validRows === 0) {
        return {
            ok: false,
            rejection: {
                status: 'rejected',
                reason: 'not-meta-ads',
                message:
                    sampled === 0
                        ? 'The dataset has only error rows from the scraper (for example "Page is private"): no ads to analyze.'
                        : `The dataset does not look like Meta Ad Library scraper output: 0 of ${sampled} sampled rows ` +
                          `have the required fields (${REQUIRED_FIELDS}).`,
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
                    `Only ${percent(validRatio)} of the sampled rows (${validRows} of ${sampled}) are ads ` +
                    `with the required fields (${REQUIRED_FIELDS}); at least ${required} is required.`,
                details,
            },
        };
    }

    return { ok: true, sampled, validRows, format };
}
