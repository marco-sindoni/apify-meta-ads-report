import { RawPlaceSchema } from './raw-schema.js';
import { detectDatasetLanguage } from './language.js';
import { normalizeRows } from './normalize.js';
import { buildQualityReport } from './quality.js';
import { checkSample } from './sample-check.js';
import { THRESHOLDS } from './thresholds.js';
import type { ValidationResult } from './types.js';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export interface ValidateOptions {
    /** Max places to keep after exclusions (input `maxPlaces`). Default: no limit. */
    maxPlaces?: number;
}

/**
 * Validates scraper rows and normalizes them into places (spec 001).
 * Pure and synchronous: no network, no Apify, no LLM, no charging. Never throws on bad data.
 */
export function validateAndNormalize(rows: readonly unknown[], options: ValidateOptions = {}): ValidationResult {
    const sample = checkSample(rows);
    if (!sample.ok) return sample.rejection;

    const sampleRows = rows
        .slice(0, THRESHOLDS.sampleSize)
        .map((row) => RawPlaceSchema.safeParse(row))
        .filter((r) => r.success)
        .map((r) => r.data);
    const language = detectDatasetLanguage(sampleRows);

    const normalized = normalizeRows(rows, {
        language,
        ...(options.maxPlaces === undefined ? {} : { maxPlaces: options.maxPlaces }),
    });
    const { excluded, rowsInvalid } = normalized;
    // Counted before the maxPlaces limit: the limit is the user's choice, not a data problem.
    const remaining = normalized.places.length + normalized.truncatedByLimit;
    if (remaining < THRESHOLDS.minPlaces) {
        return {
            status: 'rejected',
            reason: 'too-few-places',
            message:
                `Only ${remaining} open places remain after excluding ${excluded.permanentlyClosed} permanently closed, ` +
                `${excluded.temporarilyClosed} temporarily closed, ${plural(excluded.duplicates, 'duplicate')} and ` +
                `${plural(rowsInvalid, 'invalid row')}; at least ${THRESHOLDS.minPlaces} are required for a report.`,
            details: { places: remaining, minPlaces: THRESHOLDS.minPlaces, ...excluded, invalid: rowsInvalid },
        };
    }

    return { status: 'accepted', places: normalized.places, quality: buildQualityReport(normalized, language) };
}

// Public API (contracts/validate-and-normalize.md).
export { THRESHOLDS, type Thresholds } from './thresholds.js';
export { parseDayHours } from './hours/parse-day.js';
export { parseWeekHours, parseWeekHoursDetailed, type HoursEntry, type ParsedWeek } from './hours/parse-week.js';
export * from './types.js';
