/**
 * Reference copy of the approved prices and of the measured costs (spec 010, data-model.md PriceList).
 * The real prices live in the Apify Console: the actor reads them from the platform at run time and never
 * imports this file. Used only to generate the pricing tables of docs/prezzi.md and README.md.
 */

export const TIERS = ['FREE', 'BRONZE', 'SILVER', 'GOLD'] as const;
export type Tier = (typeof TIERS)[number];
export type TierPrices = Readonly<Record<Tier, number>>;

export const PRICES = Object.freeze({
    /** Date the price list was approved by Marco (FR-002, "medium" level; place-analyzed raised in the Console on 2026-12-20). */
    listedAt: '2026-12-20',
    events: Object.freeze({
        report: Object.freeze({ FREE: 0.05, BRONZE: 0.05, SILVER: 0.04, GOLD: 0.03 }) as TierPrices,
        placeAnalyzed: Object.freeze({ FREE: 0.002, BRONZE: 0.002, SILVER: 0.0018, GOLD: 0.0016 }) as TierPrices,
    }),
    /** Share of the event revenue paid to the developer (Apify keeps 20%). */
    developerShare: 0.8,
});

/** Google Maps Scraper (compass/crawler-google-places), event `place-scraped`, public Store listing. */
export const SCRAPER = Object.freeze({
    readAt: '2026-12-19',
    placeScraped: Object.freeze({ FREE: 0.004, BRONZE: 0.003, SILVER: 0.002, GOLD: 0.0015 }) as TierPrices,
});

/**
 * Apify's OpenRouter Actor (apify/openrouter), billed on the customer's account (checked on 2026-12-20 from a
 * second account, docs/verifica-addebito.md). Event `openrouter-api-usage` counts the real model cost in units of
 * 0.00001 USD but charges 0.0001 USD per unit on the FREE tier: free-plan customers pay 10× the token cost.
 */
export const OPENROUTER = Object.freeze({
    readAt: '2026-12-20',
    tokenCostMultiplier: Object.freeze({ FREE: 10, BRONZE: 1, SILVER: 1, GOLD: 1 }) as TierPrices,
    /** `apify-actor-start` of its standby run (256 MB), at most one per report. */
    actorStartUsd: Object.freeze({ FREE: 0.001, BRONZE: 0.00001, SILVER: 0.00001, GOLD: 0.00001 }) as TierPrices,
});

/** Highest costs measured on real runs, in USD per report (source files in `source`). */
export const MEASURED = Object.freeze({
    /** Platform usage of our run in dataset mode (100 places). */
    computeDatasetUsd: 0.0008,
    /** Platform usage of our run in search mode (the run waits for the scraper). */
    computeSearchUsd: 0.0014,
    /** LLM through Apify's OpenRouter proxy, whole composition, model token cost (paid-tier rate). */
    llmUsd: 0.0033,
    /** Anonymous run record (spec 013), paid by the developer. */
    telemetryUsd: 0.0001,
    source: 'docs/run-reali.md, docs/run-reali-007.md, docs/run-reali-008.md, docs/run-reali-011.md, docs/run-reali-2026-12-19-domande-1-21.md, docs/run-reali-013.md',
});

/** Places of the minimum report (spec 006 OUTPUT.minPlaces). */
export const MIN_PLACES = 10;

/** Rounds a USD amount up to the cent. */
export const ceilCents = (usd: number) => Math.ceil(usd * 100 - 1e-9) / 100;

/** Minimum maximum-cost-per-run a customer can set in the Console (FR-005): report + 10 places, FREE prices. */
export const MINIMAL_MAX_TOTAL_CHARGE_USD = ceilCents(
    PRICES.events.report.FREE + MIN_PLACES * PRICES.events.placeAnalyzed.FREE,
);
