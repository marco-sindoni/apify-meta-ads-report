import { percent } from './sample-check.js';
import { THRESHOLDS } from './thresholds.js';
import {
    COVERAGE_FIELDS,
    type Ad,
    type CoverageField,
    type DatasetProfile,
    type Language,
    type ModuleAvailability,
    type ModuleStatus,
} from './types.js';

const PRESENT: Record<CoverageField, (a: Ad) => boolean> = {
    text: (a) => a.text !== null || a.title !== null,
    landing: (a) => a.landingDomain !== null,
    cta: (a) => a.cta !== null || a.ctaType !== null,
    euReach: (a) => a.euReach !== null,
    ageGender: (a) => a.ageGenderReach.length > 0,
    endDate: (a) => a.endDate !== null,
    platforms: (a) => a.platforms.length > 0,
};

/** Share (0-1) of ads where each relevant field is present (FR-011). */
export function computeProfile(ads: readonly Ad[], language: Language): DatasetProfile {
    const coverage = {} as Record<CoverageField, number>;
    for (const f of COVERAGE_FIELDS) {
        coverage[f] = ads.length === 0 ? 0 : ads.filter(PRESENT[f]).length / ads.length;
    }
    return {
        language,
        adCount: ads.length,
        advertiserCount: new Set(ads.map((a) => a.advertiserId)).size,
        activeCount: ads.filter((a) => a.active).length,
        coverage,
    };
}

const count = (p: DatasetProfile, f: CoverageField) => Math.round(p.coverage[f] * p.adCount);

function needCoverage(p: DatasetProfile, f: CoverageField, label: string, min: number): string | null {
    const value = p.coverage[f];
    if (value >= min) return null;
    return `${label} are available for ${percent(value)} of ads (${count(p, f)} of ${p.adCount}); at least ${percent(min)} is required.`;
}

function status(...reasons: Array<string | null>): ModuleStatus {
    const failed = reasons.filter((r): r is string => r !== null);
    return failed.length === 0 ? { available: true } : { available: false, reason: failed.join(' ') };
}

/** Which modules can run, with readable reasons for the others (FR-011). */
export function computeModules(p: DatasetProfile): ModuleAvailability {
    const t = THRESHOLDS.modules;
    const reachCount = count(p, 'euReach');
    return {
        advertisers: { available: true },
        longevity:
            p.activeCount > 0
                ? { available: true }
                : {
                      available: false,
                      reason: 'None of the ads is still running, so there is no running time to rank.',
                  },
        calendar: { available: true },
        messaging: status(needCoverage(p, 'text', 'Ad texts', t.messaging.text)),
        audience: status(
            needCoverage(
                p,
                'euReach',
                'EU/UK reach data (Meta publishes it only for ads shown in the EU or UK)',
                t.audience.euReach,
            ),
            reachCount < t.audience.minAdsWithReach
                ? `Only ${reachCount} ads have reach data; at least ${t.audience.minAdsWithReach} are required.`
                : null,
        ),
        explore: { available: true },
    };
}
