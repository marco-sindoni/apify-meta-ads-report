/**
 * Revenue estimate from the charged events of the telemetry (spec 015 FR-006, research R3, data-model.md
 * RevenueEstimate). The tier of a customer is not recorded, so the estimate is a range between the cheapest and
 * the most expensive tier. Values are never rounded here.
 */
import type { TelemetryRecord } from '../../src/telemetry/index.js';
import type { Pricing } from './sources.js';

export interface RevenueEstimate {
    events: Record<string, number>;
    grossMinUsd: number;
    grossMaxUsd: number;
    operatorShare: number;
    netMinUsd: number;
    netMaxUsd: number;
    tierMin: string | null;
    tierMax: string | null;
    /** Charged events with no price in the current pricing. */
    unpricedEvents: string[];
}

export function chargedEvents(records: readonly TelemetryRecord[]): Record<string, number> {
    const events: Record<string, number> = {};
    for (const r of records) for (const [e, n] of Object.entries(r.charged)) events[e] = (events[e] ?? 0) + n;
    return events;
}

export function estimateRevenue(records: readonly TelemetryRecord[], pricing: Pricing): RevenueEstimate {
    const events = chargedEvents(records);
    const tierNames = [...new Set(Object.values(pricing.events).flatMap((e) => Object.keys(e.tiers)))];
    const priceIn = (event: string, tier: string) => {
        const tiers = pricing.events[event]?.tiers ?? {};
        return tiers[tier] ?? tiers.ALL ?? 0;
    };
    const unpricedEvents = Object.keys(events)
        .filter((e) => Object.keys(pricing.events[e]?.tiers ?? {}).length === 0)
        .sort();
    const totals = tierNames.map((tier): [string, number] => [
        tier,
        Object.entries(events).reduce((sum, [e, n]) => sum + n * priceIn(e, tier), 0),
    ]);
    totals.sort((a, b) => a[1] - b[1]);
    const min = totals[0];
    const max = totals.at(-1);
    const operatorShare = 1 - pricing.apifyMarginPercentage;
    const grossMinUsd = min?.[1] ?? 0;
    const grossMaxUsd = max?.[1] ?? 0;
    return {
        events,
        grossMinUsd,
        grossMaxUsd,
        operatorShare,
        netMinUsd: grossMinUsd * operatorShare,
        netMaxUsd: grossMaxUsd * operatorShare,
        tierMin: min?.[0] ?? null,
        tierMax: max?.[0] ?? null,
        unpricedEvents,
    };
}
