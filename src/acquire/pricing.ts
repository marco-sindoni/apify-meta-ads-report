import { z } from 'zod';
import { ACQUIRE } from './constants.js';
import type { ApifyGateway } from './gateway.js';

/** Price per ad of the scraper for this customer (spec 010, data-model.md ScraperPrice). */
export interface ScraperPrice {
    pricePerAd: number;
    /** Lowest maximum cost per run the scraper accepts (`minimalMaxTotalChargeUsd`); a lower limit is refused. */
    minimumChargeUsd: number;
    /** `listing`: read from the scraper's public Store record; `fallback`: highest known price. */
    source: 'listing' | 'fallback';
}

const tierPrice = z.object({ tieredEventPriceUsd: z.number().positive() });

/** The part of the scraper's Store record we read; anything else is ignored (untrusted external data). */
const ListingSchema = z.object({
    pricingInfos: z
        .array(
            z.object({
                minimalMaxTotalChargeUsd: z.number().min(0).nullish(),
                pricingPerEvent: z
                    .object({
                        actorChargeEvents: z.record(
                            z.string(),
                            z.object({
                                eventPriceUsd: z.number().positive().optional(),
                                eventTieredPricingUsd: z
                                    .object({ FREE: tierPrice.optional(), BRONZE: tierPrice.optional() })
                                    .optional(),
                            }),
                        ),
                    })
                    .optional(),
            }),
        )
        .min(1),
});

/**
 * Price per ad from a Store record: the last price list, event `apify-default-dataset-item`, FREE price for customers on the
 * free plan and BRONZE (the highest paid tier price) for paying ones. Undefined when the record has another shape.
 */
export function priceFromListing(
    listing: unknown,
    userIsPaying: boolean,
): { pricePerAd: number; minimumChargeUsd: number } | undefined {
    const parsed = ListingSchema.safeParse(listing);
    if (!parsed.success) return undefined;
    const latest = parsed.data.pricingInfos.at(-1);
    const event = latest?.pricingPerEvent?.actorChargeEvents[ACQUIRE.scraperItemEvent];
    if (!event) return undefined;
    const tiered = userIsPaying ? event.eventTieredPricingUsd?.BRONZE : event.eventTieredPricingUsd?.FREE;
    const pricePerAd = tiered?.tieredEventPriceUsd ?? event.eventPriceUsd;
    if (pricePerAd === undefined) return undefined;
    return { pricePerAd, minimumChargeUsd: latest?.minimalMaxTotalChargeUsd ?? 0 };
}

/** Reads the scraper's price for this customer; never throws, falls back to the highest known price (research R4). */
export async function readScraperPrice(gateway: ApifyGateway): Promise<ScraperPrice> {
    const paying = gateway.userIsPaying();
    let listing: unknown;
    try {
        listing = await gateway.getScraperListing();
    } catch {
        listing = undefined;
    }
    const price = priceFromListing(listing, paying);
    if (price !== undefined) return { ...price, source: 'listing' };
    return {
        pricePerAd: paying ? ACQUIRE.scraperFallbackPricePaid : ACQUIRE.scraperFallbackPriceFree,
        minimumChargeUsd: ACQUIRE.scraperFallbackMinimumUsd,
        source: 'fallback',
    };
}
