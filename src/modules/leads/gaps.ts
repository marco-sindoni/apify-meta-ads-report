import type { CoverageField, DatasetProfile, Place } from '../../data/types.js';
import { GAP_WEIGHTS, LOW_RATING_BELOW, LOW_RATING_MIN_REVIEWS } from './config.js';
import { GAP_CODES, type GapCode } from './params.js';
import type { Gap } from './schema.js';

/** Fixed English labels (research R8); numbers stay in `values`, formatted by the renderer. */
export const GAP_LABELS: Readonly<Record<GapCode, string>> = Object.freeze({
    noWebsite: 'No website',
    unclaimed: 'Unclaimed Google listing',
    noPhone: 'No phone number',
    noHours: 'No opening hours',
    lowRating: 'Low rating with many reviews',
});

/** The dataset field each gap depends on: a gap is not evaluable when its field was never collected. */
const GAP_FIELD: Readonly<Record<GapCode, CoverageField>> = Object.freeze({
    noWebsite: 'website',
    unclaimed: 'unclaimed',
    noPhone: 'phone',
    noHours: 'hours',
    lowRating: 'rating',
});

const HAS_GAP: Readonly<Record<GapCode, (p: Place) => boolean>> = Object.freeze({
    noWebsite: (p) => p.website === null,
    unclaimed: (p) => p.unclaimed === true,
    noPhone: (p) => p.phone === null,
    // Hours present but partly unparsed are a parser limit, not a gap of the place.
    noHours: (p) => p.hours === null,
    lowRating: (p) =>
        p.rating !== null &&
        p.rating < LOW_RATING_BELOW &&
        p.reviewsCount !== null &&
        p.reviewsCount >= LOW_RATING_MIN_REVIEWS,
});

/** Gaps in canonical order: weight descending, then GAP_CODES order. */
const BY_WEIGHT: readonly GapCode[] = [...GAP_CODES].sort((a, b) => GAP_WEIGHTS[b] - GAP_WEIGHTS[a]);

/** Splits the selected gaps into evaluable ones and ones whose field has zero coverage (FR-022). */
export function splitEvaluable(
    selected: readonly GapCode[],
    profile: DatasetProfile,
): { evaluable: GapCode[]; notEvaluable: GapCode[] } {
    const evaluable: GapCode[] = [];
    const notEvaluable: GapCode[] = [];
    for (const gap of BY_WEIGHT) {
        if (!selected.includes(gap)) continue;
        ((profile.coverage[GAP_FIELD[gap]] ?? 0) > 0 ? evaluable : notEvaluable).push(gap);
    }
    return { evaluable, notEvaluable };
}

/** The gaps of a place among `gaps`, heaviest first, with labels and values. */
export function findGaps(place: Place, gaps: readonly GapCode[]): Gap[] {
    return BY_WEIGHT.filter((gap) => gaps.includes(gap) && HAS_GAP[gap](place)).map((code) =>
        code === 'lowRating'
            ? {
                  code,
                  label: GAP_LABELS[code],
                  values: { rating: place.rating as number, reviewsCount: place.reviewsCount as number },
              }
            : { code, label: GAP_LABELS[code] },
    );
}

export function gapFieldOf(gap: GapCode): CoverageField {
    return GAP_FIELD[gap];
}
