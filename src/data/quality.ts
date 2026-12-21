import type { NormalizeResult } from './normalize.js';
import { computeModules, computeProfile } from './profile.js';
import type { RawFormat } from './raw-schema.js';
import type { Language, QualityReport } from './types.js';

/** Data quality report from the normalization result (FR-010, FR-011). */
export function buildQualityReport(n: NormalizeResult, language: Language, sourceFormat: RawFormat): QualityReport {
    const profile = computeProfile(n.ads, language);
    return {
        rowsRead: n.rowsRead,
        rowsValid: n.rowsValid,
        rowsInvalid: n.rowsInvalid,
        excluded: { ...n.excluded },
        truncatedByLimit: n.truncatedByLimit,
        notFoundSources: n.notFoundSources,
        sourceFormat,
        profile,
        modules: computeModules(profile),
    };
}
