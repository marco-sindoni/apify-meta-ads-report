/**
 * Weights and thresholds of the leads module (spec 003, research R1/R2).
 * Initial values, to be revised on real data after launch: change them here, never in the logic.
 */

/** Weight of each gap; their sum saturates at GAP_SATURATION. */
export const GAP_WEIGHTS = Object.freeze({
    noWebsite: 40,
    unclaimed: 30,
    lowRating: 25,
    noHours: 15,
    noPhone: 15,
});

/** Gap weight that already counts as the maximum gap component. */
export const GAP_SATURATION = 60;

/** Reviews at which demand reaches 1 (log scale below). */
export const DEMAND_CAP_REVIEWS = 1000;

/** Share of the score given to demand; the rest goes to gaps. */
export const DEMAND_WEIGHT = 0.5;

/** A rating strictly below this, with at least LOW_RATING_MIN_REVIEWS reviews, is a gap. */
export const LOW_RATING_BELOW = 4.0;
export const LOW_RATING_MIN_REVIEWS = 20;

/** Points removed from the score of a possible chain (same name repeated in the dataset). */
export const CHAIN_PENALTY = 15;

/** Categories shown in the byCategory aggregate; the others are summed in "other". */
export const MAX_CATEGORY_GROUPS = 8;

/** Size cap (estimated tokens) of the composer package of one leads run. */
export const COMPOSER_TOKEN_CAP = 2000;
