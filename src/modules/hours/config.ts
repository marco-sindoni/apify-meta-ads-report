/** Thresholds and weights of the hours module (spec 008, data-model.md Configurazione, research R1–R8). */
export const HOURS = Object.freeze({
    /** A place is open in an hour when open for at least this many minutes of it. */
    OPEN_MINUTES: 30,
    /** An hour slot is active when the best day share of the offer at that hour, or the context share, reaches this. */
    ACTIVE_SHARE: 0.25,
    /** Context mode needs at least this share of places outside the searched categories. */
    MIN_CONTEXT_SHARE: 0.1,
    WEIGHTS: Object.freeze({ day: 1, context: 1 }),
    /** A slot is uncovered from this score; a reason applies from this weighted signal / 100. */
    UNCOVERED_MIN: 40,
    /** Open in the slot starting at this hour on some day = open late. */
    LATE_HOUR: 22,
    /** Fewer offer places with readable hours than this: no ranking. */
    MIN_PLACES: 10,
    MAX_COVERERS: 50,
    DEFAULT_TOP_K: 5,
    /** byDay counts the hours in which at least this share of the offer is open. */
    HALF_OPEN_SHARE: 0.5,
});
