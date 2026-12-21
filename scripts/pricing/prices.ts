/**
 * Reference copy of the approved prices and of the measured costs (spec 001).
 * The real prices live in the actor's settings on Apify: the actor reads them from the platform at run time and never
 * imports this file. Used only to generate the pricing tables of docs/prezzi.md and README.md.
 */

export const TIERS = ['FREE', 'BRONZE', 'SILVER', 'GOLD'] as const;
export type Tier = (typeof TIERS)[number];
export type TierPrices = Readonly<Record<Tier, number>>;

export const PRICES = Object.freeze({
    /** Date of the price list (spec 001 M1; decided by Claude on Marco's delegation of 2026-12-21). */
    listedAt: '2026-12-21',
    events: Object.freeze({
        report: Object.freeze({ FREE: 0.1, BRONZE: 0.1, SILVER: 0.08, GOLD: 0.06 }) as TierPrices,
        adAnalyzed: Object.freeze({ FREE: 0.002, BRONZE: 0.002, SILVER: 0.0018, GOLD: 0.0016 }) as TierPrices,
    }),
    /** Share of the event revenue paid to the developer (Apify keeps 20%). */
    developerShare: 0.8,
});

/** curious_coder/facebook-ads-library-scraper, event `apify-default-dataset-item`, same price for every plan. */
export const SCRAPER = Object.freeze({
    readAt: '2026-12-21',
    adScrapedUsd: 0.00075,
    /** `apify-actor-start`. */
    startUsd: 0.00005,
    /** The scraper may return, and bill, up to this many ads over the limit of each page or keyword. */
    overshootPerSource: 30,
});

/**
 * Apify's OpenRouter Actor (apify/openrouter), billed on the customer's account (checked on 2026-12-20 from a
 * second account with our Google Maps actor). Event `openrouter-api-usage` counts the real model cost in units of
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
    /** Platform usage of our run in dataset mode (100 ads). */
    computeDatasetUsd: 0.0008,
    /** Platform usage of our run in search mode (the run waits for the scraper). */
    computeSearchUsd: 0.0014,
    /** LLM through Apify's OpenRouter proxy, whole composition, model token cost (paid-tier rate). */
    llmUsd: 0.0033,
    /** Anonymous run record (spec 013), paid by the developer. */
    telemetryUsd: 0.0001,
    source: 'docs/run-reali.md, docs/run-reali-007.md, docs/run-reali-008.md, docs/run-reali-011.md, docs/run-reali-2026-12-19-domande-1-21.md, docs/run-reali-013.md',
});

/** Ads of the minimum report (OUTPUT.minAds). */
export const MIN_ADS = 10;

/** Rounds a USD amount up to the cent. */
export const ceilCents = (usd: number) => Math.ceil(usd * 100 - 1e-9) / 100;

/** Minimum maximum-cost-per-run a customer can set in the Console: report + 10 ads, FREE prices. */
export const MINIMAL_MAX_TOTAL_CHARGE_USD = ceilCents(
    PRICES.events.report.FREE + MIN_ADS * PRICES.events.adAnalyzed.FREE,
);
