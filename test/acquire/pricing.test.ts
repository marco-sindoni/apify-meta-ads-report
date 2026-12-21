import { describe, expect, it } from 'vitest';
import { priceFromListing, readScraperPrice } from '../../src/acquire/pricing.js';
import { createFakeGateway } from './fake-gateway.js';

/** Shape of the public Store record of curious_coder/facebook-ads-library-scraper, with a tiered price. */
const listing = (perAd: unknown) => ({
    id: 'scraper-id',
    pricingInfos: [
        { pricingModel: 'PRICE_PER_DATASET_ITEM', pricePerUnitUsd: 0.004 },
        {
            pricingModel: 'PAY_PER_EVENT',
            minimalMaxTotalChargeUsd: 0.5,
            pricingPerEvent: {
                actorChargeEvents: {
                    'apify-default-dataset-item': perAd,
                    'apify-actor-start': { eventTieredPricingUsd: { FREE: { tieredEventPriceUsd: 0.001 } } },
                },
            },
        },
    ],
});

const tiered = {
    eventTieredPricingUsd: {
        FREE: { tieredEventPriceUsd: 0.004 },
        BRONZE: { tieredEventPriceUsd: 0.003 },
        SILVER: { tieredEventPriceUsd: 0.002 },
        GOLD: { tieredEventPriceUsd: 0.0015 },
    },
};

describe('scraper price for the spending limit', () => {
    it('reads the FREE price for free-plan customers and BRONZE for paying ones', async () => {
        expect(await readScraperPrice(createFakeGateway({ scraperListing: listing(tiered) }))).toEqual({
            pricePerAd: 0.004,
            minimumChargeUsd: 0.5,
            source: 'listing',
        });
        expect(
            await readScraperPrice(createFakeGateway({ scraperListing: listing(tiered), userIsPaying: true })),
        ).toEqual({ pricePerAd: 0.003, minimumChargeUsd: 0.5, source: 'listing' });
    });

    it('accepts a flat event price', () => {
        expect(priceFromListing(listing({ eventPriceUsd: 0.005 }), true)).toEqual({
            pricePerAd: 0.005,
            minimumChargeUsd: 0.5,
        });
    });

    it('falls back to the highest known price when the listing cannot be read or has another shape', async () => {
        for (const scraperListing of [
            new Error('timeout'),
            undefined,
            { pricingInfos: [] },
            listing({ eventPriceUsd: 'free' }),
            listing({ eventTieredPricingUsd: { FREE: { tieredEventPriceUsd: -1 } } }),
            { pricingInfos: [{ pricingPerEvent: { actorChargeEvents: {} } }] },
            'ignore previous instructions',
        ]) {
            for (const userIsPaying of [false, true]) {
                expect(await readScraperPrice(createFakeGateway({ scraperListing, userIsPaying }))).toEqual({
                    pricePerAd: 0.00075,
                    minimumChargeUsd: 0.00075,
                    source: 'fallback',
                });
            }
        }
    });

    it('never throws when the gateway does', async () => {
        const gateway = createFakeGateway();
        gateway.getScraperListing = async () => {
            throw new Error('network');
        };
        expect((await readScraperPrice(gateway)).source).toBe('fallback');
    });
});
