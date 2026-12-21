import { EVENTS, OUTPUT } from './constants.js';
import type { ChargerPricing } from './charge.js';

/**
 * Search mode only (spec 010 FR-006): the scraper's share of the limit. `scraperBudgetUsd` is passed to the scraper
 * run as its own maximum cost; `reserveUsd` is kept aside for the scraper's start and the LLM.
 */
export interface ScraperShare {
    scraperPricePerAd: number;
    scraperBudgetUsd: number;
    reserveUsd: number;
}

/** How many ads the user's spending limit covers (data-model.md SpendingCap). */
export type SpendingCap =
    | ({ kind: 'none'; requested: number; applied: number } & Partial<ScraperShare>)
    | ({ kind: 'reduced'; requested: number; applied: number; limitUsd: number } & Partial<ScraperShare>)
    | {
          kind: 'insufficient';
          requested: number;
          applied: number;
          limitUsd: number;
          requiredUsd: number;
          /** True when the limit had to cover the scraper too (search mode). */
          scraper?: boolean;
      };

/** Search-mode facts the limit must cover besides the report events (spec 010 contracts/budget.md). */
export interface SearchCost {
    /** Number of source URLs: the scraper looks for ⌈ads / sources⌉ ads per URL. */
    sources: number;
    /** Ads the scraper may return beyond the limit of each source, paid too. */
    overshootPerSource: number;
    scraperPricePerAd: number;
    /** Added to the scraper run's own limit (its start). */
    scraperStartReserveUsd: number;
    /** Lowest limit the scraper accepts for its run: its share is never below it (research R3, verified 2026-12-19). */
    scraperMinimumUsd: number;
    /** Kept aside for the LLM calls. */
    llmReserveUsd: number;
}

/** Rounds a USD amount up to the cent, so the suggested limit is always enough. */
const ceilCents = (usd: number) => Math.ceil(usd * 100 - 1e-9) / 100;
/** Rounds a USD amount down to a tenth of a cent, so the scraper's own limit never exceeds its share. */
const floorMills = (usd: number) => Math.floor(usd * 1000 + 1e-9) / 1000;

/** Ads the scraper may return, and bill, when `ads` are requested over `sources` URLs. */
export const scraperAds = (ads: number, sources: number, overshoot = 0) =>
    Math.max(sources, 1) * (Math.ceil(ads / Math.max(sources, 1)) + overshoot);

/**
 * Stage 1b (spec 006 FR-012, spec 010 FR-006/FR-007, research R3/R4): before acquisition, the ads covered by the
 * limit together with the report event and, in search mode, the scraper run. Pure: prices and limit come from the
 * charger, the scraper price from its listing.
 */
export function spendingCap(pricing: ChargerPricing, maxAds: number, search?: SearchCost): SpendingCap {
    const none = { kind: 'none', requested: maxAds, applied: maxAds } as const;
    if (!pricing.payPerEvent || !Number.isFinite(pricing.maxTotalChargeUsd)) return none;
    const reportPrice = pricing.prices[EVENTS.report] ?? 0;
    const adPrice = pricing.prices[EVENTS.adAnalyzed] ?? 0;
    const limitUsd = pricing.maxTotalChargeUsd;
    const left = limitUsd - pricing.chargedUsd;
    if (search) return searchCap(search, { maxAds, reportPrice, adPrice, limitUsd, left, charged: pricing.chargedUsd });

    const requiredUsd = ceilCents(pricing.chargedUsd + reportPrice + OUTPUT.minAds * adPrice);
    if (left + 1e-9 < reportPrice) {
        return { kind: 'insufficient', requested: maxAds, applied: 0, limitUsd, requiredUsd };
    }
    if (adPrice <= 0) return none;
    const covered = Math.floor((left - reportPrice) / adPrice + 1e-9);
    if (covered < OUTPUT.minAds) {
        return { kind: 'insufficient', requested: maxAds, applied: 0, limitUsd, requiredUsd };
    }
    if (covered < maxAds) return { kind: 'reduced', requested: maxAds, applied: covered, limitUsd };
    return none;
}

function searchCap(
    search: SearchCost,
    c: { maxAds: number; reportPrice: number; adPrice: number; limitUsd: number; left: number; charged: number },
): SpendingCap {
    const reserveUsd = search.scraperStartReserveUsd + search.llmReserveUsd;
    const scraperCost = (n: number) =>
        scraperAds(n, search.sources, search.overshootPerSource) * search.scraperPricePerAd;
    // The scraper refuses a run limit under its minimum, so its share is at least that minimum.
    const scraperBudget = (n: number) =>
        Math.max(floorMills(scraperCost(n) + search.scraperStartReserveUsd), search.scraperMinimumUsd);
    const total = (n: number) => c.reportPrice + n * c.adPrice + scraperBudget(n) + search.llmReserveUsd;
    const fits = (n: number) => total(n) <= c.left + 1e-9;
    const perAd = c.adPrice + search.scraperPricePerAd;
    let n = perAd > 0 ? Math.min(c.maxAds, Math.floor((c.left - c.reportPrice - reserveUsd) / perAd + 1e-9)) : c.maxAds;
    while (n >= OUTPUT.minAds && !fits(n)) n--;
    if (n < OUTPUT.minAds) {
        return {
            kind: 'insufficient',
            requested: c.maxAds,
            applied: 0,
            limitUsd: c.limitUsd,
            requiredUsd: ceilCents(c.charged + total(OUTPUT.minAds)),
            scraper: true,
        };
    }
    const share: ScraperShare = {
        scraperPricePerAd: search.scraperPricePerAd,
        scraperBudgetUsd: scraperBudget(n),
        reserveUsd,
    };
    if (n < c.maxAds) return { kind: 'reduced', requested: c.maxAds, applied: n, limitUsd: c.limitUsd, ...share };
    return { kind: 'none', requested: c.maxAds, applied: c.maxAds, ...share };
}

/** Message of a run stopped by the spending limit (contracts/output.md, spec 010 contracts/budget.md). */
export function spendingLimitMessage(cap: Extract<SpendingCap, { kind: 'insufficient' }>): string {
    const what = cap.scraper
        ? `the Meta Ad Library scraper run and a report with at least ${OUTPUT.minAds} ads`
        : `a report with at least ${OUTPUT.minAds} ads`;
    return (
        `Your maximum cost per run (${cap.limitUsd.toFixed(2)} $) does not cover ${what}: ` +
        `set it to at least ${cap.requiredUsd.toFixed(2)} $.`
    );
}

/** Log line of a reduced run (spec 006 FR-012, spec 010 contracts/budget.md). */
export function spendingReducedMessage(cap: Extract<SpendingCap, { kind: 'reduced' }>): string {
    return cap.scraperBudgetUsd !== undefined
        ? `Maximum ads reduced from ${cap.requested} to ${cap.applied} so that the Meta Ad Library scraper run and ` +
              `this report together stay within your maximum cost per run (${cap.limitUsd.toFixed(2)} $).`
        : `Maximum ads reduced from ${cap.requested} to ${cap.applied} to stay within your maximum cost per run.`;
}
