import { percent } from './sample-check.js';
import { THRESHOLDS } from './thresholds.js';
import {
    COVERAGE_FIELDS,
    type CoverageField,
    type DatasetProfile,
    type Language,
    type ModuleAvailability,
    type ModuleStatus,
    type Place,
} from './types.js';

const PRESENT: Record<CoverageField, (p: Place) => boolean> = {
    location: (p) => Number.isFinite(p.location.lat) && Number.isFinite(p.location.lng),
    rating: (p) => p.rating !== null,
    reviewsCount: (p) => p.reviewsCount !== null,
    reviewsDistribution: (p) => p.reviewsDistribution !== null,
    website: (p) => p.website !== null,
    phone: (p) => p.phone !== null,
    unclaimed: (p) => p.unclaimed !== null,
    hours: (p) => p.hours !== null,
    hoursParsed: (p) => p.hours !== null && p.hours.every((d) => d.status !== 'unknown'),
    attributes: (p) => Object.keys(p.attributes).length > 0,
    reviewTexts: (p) => p.hasReviewTexts,
};

/** Share (0-1) of places where each relevant field is present and non-empty (FR-005). */
export function computeProfile(places: readonly Place[], language: Language): DatasetProfile {
    const coverage = {} as Record<CoverageField, number>;
    for (const field of COVERAGE_FIELDS) {
        const count = places.filter(PRESENT[field]).length;
        coverage[field] = places.length === 0 ? 0 : count / places.length;
    }
    return { language, placeCount: places.length, coverage };
}

function count(profile: DatasetProfile, field: CoverageField): number {
    return Math.round(profile.coverage[field] * profile.placeCount);
}

/** Checks a coverage threshold; returns a reason quoting coverage and threshold when it fails. */
function needCoverage(profile: DatasetProfile, field: CoverageField, label: string, min: number): string | null {
    const value = profile.coverage[field];
    if (value >= min) return null;
    return (
        `${label} are available for ${percent(value)} of places (${count(profile, field)} of ${profile.placeCount}); ` +
        `at least ${percent(min)} is required.`
    );
}

/** Checks a minimum number of places with a field; `what` completes "N of M places ...". */
function needCount(
    profile: DatasetProfile,
    field: CoverageField,
    label: string,
    what: string,
    min: number,
): string | null {
    const n = count(profile, field);
    if (n >= min) return null;
    return `${label}: ${n} of ${profile.placeCount} places ${what}; at least ${min} is required.`;
}

function status(...reasons: Array<string | null>): ModuleStatus {
    const failed = reasons.filter((r): r is string => r !== null);
    return failed.length === 0 ? { available: true } : { available: false, reason: failed.join(' ') };
}

/** Decides which analysis modules can run, with readable reasons for the others (FR-006, FR-007). */
export function computeModules(profile: DatasetProfile): ModuleAvailability {
    const t = THRESHOLDS.modules;
    return {
        density: status(needCoverage(profile, 'location', 'Coordinates', t.density.location)),
        leads: status(
            needCoverage(profile, 'reviewsCount', 'Review counts', t.leads.reviewsCount),
            needCount(
                profile,
                'website',
                'The dataset has no websites (the scraper probably did not collect them)',
                'have a website',
                t.leads.minPlacesWithWebsite,
            ),
        ),
        hours: status(
            needCoverage(profile, 'hoursParsed', 'Readable opening hours', t.hours.hoursParsed),
            profile.language === 'unsupported'
                ? 'The dataset language is not supported for opening hours (supported: Italian, English).'
                : null,
        ),
        quality: status(
            needCoverage(profile, 'reviewsDistribution', 'Review distributions', t.quality.reviewsDistribution),
        ),
        // Uses only name, category and coordinates, always present after validation (spec 009, research R1).
        explore: { available: true },
        reviewThemes: status(
            needCount(
                profile,
                'reviewTexts',
                'The dataset has no review texts (the scraper probably ran without reviews)',
                'have review texts',
                t.reviewThemes.minPlacesWithReviewTexts,
            ),
        ),
    };
}
