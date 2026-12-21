/** Limits of the composition (research R10). Token values are estimates from `estimateTokens` (chars / 3). */
export const COMPOSE_CONFIG = Object.freeze({
    SELECT_INPUT_CAP: 6000,
    LAYOUT_INPUT_CAP: 16000,
    /** Step 1 of the choice: modules only, no settings (spec 011). */
    SELECT_MAX_OUTPUT: 800,
    /** Step 2 of the choice: one request per run with the settings of its module only (spec 011). */
    PARAMS_INPUT_CAP: 4000,
    PARAMS_MAX_OUTPUT: 500,
    /** Below the 2,048-token output cap of the Apify OpenRouter proxy. */
    LAYOUT_MAX_OUTPUT: 2000,
    CALL_TIMEOUT_MS: 45_000,
    /** Worst case of spec 011: 2 (step 1) + 4 (step 2) + 2 (corrections) + 2 (layout). */
    MAX_LLM_CALLS: 10,
    /** Calls always kept for the layout and its correction (spec 011, FR-014). */
    LAYOUT_RESERVE: 2,
    MAX_RUNS: 4,
    ADVERTISER_LIST_LIMIT: 40,
    /** Advertiser list sizes tried, in order, when the select input is over its cap. */
    ADVERTISER_REDUCTION: Object.freeze([20, 10]),
    /** Top-K sizes tried, in order, for every composer package when the layout input is over its cap. */
    SELECTION_REDUCTION: Object.freeze([5, 3]),
    MAX_STATEMENTS: 80,
    /** Statements the partial fallback may drop from a corrected layout (spec 012, research R7). */
    MAX_DROPPED_STATEMENTS: 2,
    MAX_ERRORS_PER_CORRECTION: 20,
    MAX_ERROR_CHARS: 300,
    MAX_GENERATED_CHARS: 300,
    /** Keys listed in a validation message that says which keys are allowed. */
    MAX_KEYS_IN_MESSAGE: 30,
    QUESTION_MAX_LENGTH: 500,
    /** Longest accepted layout program, in characters (about the LAYOUT_MAX_OUTPUT tokens). */
    MAX_PROGRAM_CHARS: 8000,
    /** Structured-output limits of the primary model's provider, per request (009 real runs, 011 probe). */
    PROVIDER_MAX_OPTIONAL_FIELDS: 24,
    PROVIDER_MAX_UNION_FIELDS: 16,
});

/** Name of the only data tool of the report (O8). */
export const DATA_TOOL = 'get_report_data';
