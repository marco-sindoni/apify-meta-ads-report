import { describe, expect, it } from 'vitest';
import { estimateRevenue } from '../../../scripts/business-report/revenue.js';
import { parseActor, type Pricing } from '../../../scripts/business-report/sources.js';
import type { TelemetryRecord } from '../../../src/telemetry/index.js';
import { actorJson, NOW } from './helpers.js';

const pricing = parseActor(actorJson(), NOW).pricing as Pricing;
const run = (charged: Record<string, number>) => ({ charged }) as TelemetryRecord;

describe('revenue estimate (spec 015 FR-006, research R3)', () => {
    it('reproduces the example of the spec: 3 reports and 139 places', () => {
        const r = estimateRevenue(
            [run({ report: 1, 'place-analyzed': 46 }), run({ report: 2, 'place-analyzed': 93 })],
            pricing,
        );
        expect(r.events).toEqual({ report: 3, 'place-analyzed': 139 });
        expect(r.grossMinUsd).toBeCloseTo(0.3124, 10);
        expect(r.grossMaxUsd).toBeCloseTo(0.428, 10);
        expect(r.operatorShare).toBeCloseTo(0.8, 10);
        expect(r.netMinUsd).toBeCloseTo(0.24992, 10);
        expect(r.netMaxUsd).toBeCloseTo(0.3424, 10);
        expect(['GOLD', 'PLATINUM', 'DIAMOND']).toContain(r.tierMin);
        expect(['FREE', 'BRONZE']).toContain(r.tierMax);
    });

    it('is zero without events', () => {
        const r = estimateRevenue([run({})], pricing);
        expect([r.grossMinUsd, r.grossMaxUsd, r.netMinUsd, r.netMaxUsd]).toEqual([0, 0, 0, 0]);
    });

    it('lists events without a current price and leaves them out', () => {
        const r = estimateRevenue([run({ report: 1, 'old-event': 5 })], pricing);
        expect(r.unpricedEvents).toEqual(['old-event']);
        expect(r.grossMaxUsd).toBeCloseTo(0.05, 10);
    });

    it('uses the margin of the pricing and flat prices', () => {
        const flat: Pricing = { apifyMarginPercentage: 0.3, events: { report: { title: '', tiers: { ALL: 0.1 } } } };
        const r = estimateRevenue([run({ report: 2 })], flat);
        expect(r.grossMinUsd).toBeCloseTo(0.2, 10);
        expect(r.netMaxUsd).toBeCloseTo(0.14, 10);
    });
});
