import { describe, expect, it } from 'vitest';
import schema from '../../.actor/input_schema.json' with { type: 'json' };
import datasetSchema from '../../.actor/dataset_schema.json' with { type: 'json' };
import { exampleInput } from '../../scripts/launch.js';
import { pricingInfo, STORE_PAGE } from '../../scripts/launch/store.js';
import { PUBLIC_TASKS } from '../../scripts/launch/tasks.js';
import { PRICES } from '../../scripts/pricing/prices.js';
import { parseInput } from '../../src/input.js';

describe('store page (spec 002 FR-001, FR-003)', () => {
    it('respects the text lengths', () => {
        expect(STORE_PAGE.title.length).toBeLessThanOrEqual(63);
        expect(STORE_PAGE.description.length).toBeLessThanOrEqual(300);
        expect(STORE_PAGE.seoTitle.length).toBeLessThanOrEqual(60);
        expect(STORE_PAGE.seoDescription.length).toBeGreaterThanOrEqual(140);
        expect(STORE_PAGE.seoDescription.length).toBeLessThanOrEqual(156);
    });

    it('charges only the two events of the price list', () => {
        const { pricingPerEvent, minimalMaxTotalChargeUsd } = pricingInfo();
        const events = pricingPerEvent.actorChargeEvents;
        expect(Object.keys(events).sort()).toEqual(['ad-analyzed', 'report']);
        expect(events.report.isOneTimeEvent).toBe(true);
        expect(events.report.eventTieredPricingUsd.FREE).toEqual({ tieredEventPriceUsd: PRICES.events.report.FREE });
        expect(events['ad-analyzed'].eventTieredPricingUsd.DIAMOND).toEqual({
            tieredEventPriceUsd: PRICES.events.adAnalyzed.GOLD,
        });
        expect(minimalMaxTotalChargeUsd).toBe(0.24);
    });

    it('uses the prefilled values as example input', () => {
        expect(() => parseInput(exampleInput())).not.toThrow();
        expect(exampleInput()).toMatchObject({ maxAdsPerAdvertiser: 20 });
    });
});

describe('public tasks (spec 002 FR-006)', () => {
    it('are seven, with different names and a dataset view to show', () => {
        expect(new Set(PUBLIC_TASKS.map((t) => t.name)).size).toBe(7);
        expect(Object.keys(datasetSchema.views)).toContain('summary');
    });

    it.each(PUBLIC_TASKS.map((t) => [t.name, t] as const))('%s: lengths and input are valid', (name, t) => {
        expect(name).toMatch(/^[a-z0-9-]{3,63}$/);
        expect(t.title.length).toBeLessThanOrEqual(63);
        expect(t.description.length).toBeLessThanOrEqual(400);
        expect(t.seoTitle.length).toBeLessThanOrEqual(60);
        expect(t.seoDescription.length).toBeLessThanOrEqual(160);
        expect(t.faq).toHaveLength(3);
        for (const f of t.faq) {
            expect(f.question.length).toBeLessThanOrEqual(120);
            expect(f.answer.length).toBeLessThanOrEqual(250);
        }
        expect(Object.keys(schema.properties)).toEqual(expect.arrayContaining(Object.keys(t.input)));
        expect(() => parseInput(t.input)).not.toThrow();
    });
});
