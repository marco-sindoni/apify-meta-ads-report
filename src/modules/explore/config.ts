/** Limits, thresholds and fixed bands of the explore module (spec 009, data-model.md Configurazione, research R3). */
export const EXPLORE = Object.freeze({
    /** Groups kept in the table; the rest becomes one `others` row. */
    MAX_GROUPS: 30,
    /** Groups with fewer places are marked `fewPlaces`. */
    FEW_PLACES: 3,
    /** Note when the `notGiven` group holds more than this share of the matched places. */
    SPARSE_GROUP_SHARE: 0.2,
    NAME_MIN: 2,
    NAME_MAX: 40,
    DEFAULT_TOP_K: 10,
    /** Rating bands: lower edge (inclusive), code and fixed English label. */
    RATING_BANDS: Object.freeze([
        { from: Number.NEGATIVE_INFINITY, code: 'ratingBelow3', label: 'Below 3' },
        { from: 3, code: 'rating3', label: '3–3.9' },
        { from: 4, code: 'rating4', label: '4–4.4' },
        { from: 4.5, code: 'rating45', label: '4.5–5' },
    ] as const),
    /** Review count bands: lower edge (inclusive), code and fixed English label. */
    REVIEW_BANDS: Object.freeze([
        { from: 0, code: 'reviews0', label: 'No reviews' },
        { from: 1, code: 'reviews1', label: '1–9' },
        { from: 10, code: 'reviews10', label: '10–99' },
        { from: 100, code: 'reviews100', label: '100–999' },
        { from: 1000, code: 'reviews1000', label: '1,000+' },
    ] as const),
});
