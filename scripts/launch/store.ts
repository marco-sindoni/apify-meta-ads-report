/** Store page, prices and settings of the public Actor (spec 002): data only, applied by scripts/launch.ts. */
import { MINIMAL_MAX_TOTAL_CHARGE_USD, PRICES, type TierPrices } from '../pricing/prices.js';

export const ACTOR_NAME = 'meta-ads-competitor-report';
export const ACTOR_VERSION = '0.1';

export const STORE_PAGE = Object.freeze({
    title: 'Meta Ads Competitor Report: Facebook & Instagram Ad Analysis',
    description:
        'See what competitors advertise on Facebook and Instagram. Give their pages or a keyword, ask a question and get an interactive AI report from the Meta Ad Library: longest-running ads, offers, messages and audience. In English or Italian, every number computed from real data.',
    seoTitle: 'Facebook Ad Library Competitor Analysis Report',
    seoDescription:
        'Turn the Meta Ad Library into a competitor report: longest-running Facebook and Instagram ads, offers, messages, launch dates and EU audience by age.',
    // At most 3, from the values the API accepts; the Store adds its own newer ones after publishing.
    categories: ['SOCIAL_MEDIA', 'MARKETING', 'AI'],
});

/** Tiers above GOLD pay the GOLD price. */
const tiers = (p: TierPrices) =>
    Object.fromEntries(
        Object.entries({ ...p, PLATINUM: p.GOLD, DIAMOND: p.GOLD }).map(([tier, usd]) => [
            tier,
            { tieredEventPriceUsd: usd },
        ]),
    );

/** Pay-per-event price list: no synthetic start or dataset-item event; platform costs are paid by the developer. */
export const pricingInfo = () => ({
    pricingModel: 'PAY_PER_EVENT' as const,
    pricingPerEvent: {
        actorChargeEvents: {
            'ad-analyzed': {
                eventTitle: 'Ad analyzed',
                eventDescription:
                    'Each ad analyzed in the report. Not charged for political, duplicate or unreadable ads.',
                eventTieredPricingUsd: tiers(PRICES.events.adAnalyzed),
                isPrimaryEvent: true,
                isOneTimeEvent: false,
            },
            report: {
                eventTitle: 'Report generated',
                eventDescription:
                    'One interactive report saved to your key-value store, with the summary in your dataset. Charged only after the report is saved.',
                eventTieredPricingUsd: tiers(PRICES.events.report),
                isPrimaryEvent: false,
                isOneTimeEvent: true,
            },
        },
    },
    minimalMaxTotalChargeUsd: MINIMAL_MAX_TOTAL_CHARGE_USD,
    apifyMarginPercentage: 0.2,
});

export const RUN_OPTIONS = Object.freeze({ build: 'latest', timeoutSecs: 3600, memoryMbytes: 1024 });

/** Monthly deletion of the records older than 6 months, with the cleanup Actor of the first project. */
export const CLEANUP = Object.freeze({
    actorName: 'gmaps-report-telemetry-cleanup',
    schedule: 'meta-ads-report-telemetry-cleanup',
    cronExpression: '15 3 1 * *',
    timezone: 'Europe/Rome',
    input: { prefix: 'meta-ads-report-telemetry' },
});
