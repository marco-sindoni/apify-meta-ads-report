import type { NormalizeResult } from './normalize.js';
import { computeModules, computeProfile } from './profile.js';
import { THRESHOLDS } from './thresholds.js';
import type { Language, QualityReport } from './types.js';

/** Builds the data quality report from the normalization result (FR-020). */
export function buildQualityReport(normalized: NormalizeResult, language: Language): QualityReport {
    const profile = computeProfile(normalized.places, language);
    return {
        rowsRead: normalized.rowsRead,
        rowsValid: normalized.rowsValid,
        rowsInvalid: normalized.rowsInvalid,
        excluded: { ...normalized.excluded },
        truncatedByLimit: normalized.truncatedByLimit,
        profile,
        modules: computeModules(profile),
        hoursWarnings: {
            placesWithUnknownDays: normalized.hours.placesWithUnknownDays,
            placesWithRepeatedDays: normalized.hours.placesWithRepeatedDays,
            unknownSamples: normalized.hours.unknownTexts.slice(0, THRESHOLDS.maxUnknownSamples),
        },
    };
}
