/**
 * Constants of the acquisition phase (spec 002, contracts/acquire.md).
 * Initial values, to be revised after the first real runs: change them here, never in the logic.
 */
export const ACQUIRE = Object.freeze({
    /** Google Maps Scraper by compass, launched as a child run in search mode. */
    scraperActorId: 'compass/crawler-google-places',
    /** Upper bound for the scraper run timeout, in seconds (research R4). */
    scraperMaxSecs: 900,
    /** Time kept for the later pipeline stages after the scraper finishes, in seconds. */
    safetyMarginSecs: 120,
    /** Below this budget the scraper is not started at all, in seconds. */
    minScraperSecs: 60,
    /** Dataset mode reads up to this many rows per requested place (FR-010). */
    datasetReadFactor: 2,
    /** Hard ceiling of rows read in dataset mode (FR-010). */
    maxDatasetRows: 2000,
    /** Language the scraper is always launched with (constitution, technical constraints). */
    scraperLanguage: 'en',
    /** Charge event of the scraper billed per place (spec 010, research R4). */
    scraperPlaceEvent: 'place-scraped',
    /**
     * Scraper price per place used when its public price list cannot be read: the highest known for the customer
     * type (list of 2026-12-19: FREE 0.004, BRONZE 0.003, SILVER 0.002, GOLD 0.0015 USD).
     */
    scraperFallbackPriceFree: 0.004,
    scraperFallbackPricePaid: 0.003,
    /**
     * Lowest maximum cost the scraper accepts for its run, used when its listing cannot be read. A lower limit is
     * refused at start ("max-total-charge-usd-below-minimum", checked on a real call on 2026-12-19).
     */
    scraperFallbackMinimumUsd: 0.5,
    /**
     * Kept aside in the spending limit, in USD (research R3): the first half is added to the scraper run's own limit
     * (its start event), the second half covers the LLM calls.
     */
    scraperStartReserveUsd: 0.005,
    llmReserveUsd: 0.005,
    /** Timeout for reading the scraper's price list, in seconds. */
    scraperListingTimeoutSecs: 5,
} as const);
