/**
 * Constants of the acquisition phase (spec 001, plan R1/R3).
 * Initial values, to be revised after the first real runs: change them here, never in the logic.
 */
export const ACQUIRE = Object.freeze({
    /** Meta Ad Library scraper by curious_coder, launched as a child run in search mode (plan R1). */
    scraperActorId: 'curious_coder/facebook-ads-library-scraper',
    /** Upper bound for the scraper run timeout, in seconds. */
    scraperMaxSecs: 900,
    /** Time kept for the later pipeline stages after the scraper finishes, in seconds. */
    safetyMarginSecs: 120,
    /** Below this budget the scraper is not started at all, in seconds. */
    minScraperSecs: 60,
    /** The scraper may return up to this many ads more than the limit per source (its README). */
    scraperOvershootPerSource: 30,
    /** Charge event of the scraper billed per ad. */
    scraperItemEvent: 'apify-default-dataset-item',
    /** Price per ad used when the scraper's price list cannot be read (list of 2026-12-21: 0.00075 USD for all plans). */
    scraperFallbackPriceFree: 0.00075,
    scraperFallbackPricePaid: 0.00075,
    /** Lowest maximum cost the scraper accepts, used when its listing cannot be read (2026-12-21: 0.00075 USD). */
    scraperFallbackMinimumUsd: 0.00075,
    /**
     * Kept aside in the spending limit, in USD: the first half is added to the scraper run's own limit
     * (its start event), the second half covers the LLM calls.
     */
    scraperStartReserveUsd: 0.005,
    llmReserveUsd: 0.005,
    /** Timeout for reading the scraper's price list, in seconds. */
    scraperListingTimeoutSecs: 5,
} as const);
