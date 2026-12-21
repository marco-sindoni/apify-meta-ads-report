/** Thresholds and weights of the density module (spec 007, data-model.md Configurazione, research R2–R5). */
export const DENSITY = Object.freeze({
    /** Fewer places than this (after isolated ones): no ranking. */
    MIN_PLACES: 10,
    /** A zone is judgeable with at least this many places (offer + context). */
    MIN_ZONE_PLACES: 3,
    /** Fewer judgeable zones than this: no ranking. */
    MIN_JUDGEABLE_ZONES: 2,
    /** The demand signal needs at least this many offer places in the zone, otherwise it is neutral. */
    MIN_DEMAND_OFFER: 2,
    /** Candidate zone sides in meters for the automatic choice, ascending. */
    CANDIDATE_SIZES: Object.freeze([250, 500, 1000, 2000, 5000, 10_000]),
    MIN_CELL_SIZE: 200,
    MAX_CELL_SIZE: 10_000,
    /** Most cells in the rectangle of the populated zones. */
    MAX_GRID_CELLS: 2500,
    /** Context mode needs at least this share of places outside the searched categories. */
    MIN_CONTEXT_SHARE: 0.1,
    WEIGHTS: Object.freeze({ demand: 0.5, scarcity: 0.5 }),
    /** A zone is underserved from this score. */
    UNDERSERVED_MIN: 60,
    /** Demand signal from which the "highDemand" reason applies (twice the area median). */
    HIGH_DEMAND_D: 0.75,
    /** Scarcity signal from which the "lowShare" reason applies. */
    LOW_SHARE_S: 0.5,
    /** log2 of reviews per place against the median is clamped to ±this. */
    DEMAND_LOG_CLAMP: 2,
    ISOLATION: Object.freeze({ minKm: 15, iqrFactor: 3, maxShare: 0.05 }),
    MAX_GAPS: 20,
    GAP_MIN_NEIGHBORS: 3,
    BY_ZONE_ROWS: 10,
    DEFAULT_TOP_K: 5,
});
