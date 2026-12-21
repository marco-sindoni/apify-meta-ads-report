import { normalizeRows } from './normalize.js';
import { buildQualityReport } from './quality.js';
import { checkSample } from './sample-check.js';
import { THRESHOLDS } from './thresholds.js';
import type { Language, ValidationResult } from './types.js';

export interface ValidateOptions {
    /** Report language (input `reportLanguage`). */
    language: Language;
    /** Moment of collection (ISO 8601): end of the running time of active ads. */
    collectedAt: string;
    /** Max ads kept after exclusions. Default: no limit. */
    maxAds?: number;
}

/**
 * Validates scraper rows and normalizes them into ads (spec 001 FR-008..FR-011).
 * Pure and synchronous: no network, no Apify, no LLM, no charging. Never throws on bad data.
 */
export function validateAndNormalize(rows: readonly unknown[], options: ValidateOptions): ValidationResult {
    const sample = checkSample(rows);
    if (!sample.ok) return sample.rejection;

    const normalized = normalizeRows(rows, {
        collectedAt: options.collectedAt,
        ...(options.maxAds === undefined ? {} : { maxAds: options.maxAds }),
    });
    const { excluded, rowsInvalid } = normalized;
    const remaining = normalized.ads.length + normalized.truncatedByLimit;
    if (remaining < THRESHOLDS.minAds) {
        return {
            status: 'rejected',
            reason: 'too-few-ads',
            message:
                `Only ${remaining} ads remain after excluding ${excluded.political} political or social-issue ads, ` +
                `${excluded.duplicates} duplicates, ${excluded.errors} scraper error rows and ${rowsInvalid} invalid rows; ` +
                `at least ${THRESHOLDS.minAds} are required for a report.` +
                (normalized.notFoundSources.length > 0
                    ? ` Pages not found or private: ${normalized.notFoundSources.length}.`
                    : ''),
            details: { ads: remaining, minAds: THRESHOLDS.minAds, ...excluded, invalid: rowsInvalid },
        };
    }

    return {
        status: 'accepted',
        ads: normalized.ads,
        quality: buildQualityReport(normalized, options.language, sample.format),
    };
}

export { THRESHOLDS, type Thresholds } from './thresholds.js';
export { detectAngles, detectOffers } from './offers.js';
export { domainOf, httpUrl } from './normalize.js';
export * from './types.js';
