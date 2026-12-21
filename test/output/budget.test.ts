import { describe, expect, it } from 'vitest';
import {
    scraperPlaces,
    spendingCap,
    spendingLimitMessage,
    spendingReducedMessage,
    type SearchCost,
    type SpendingCap,
} from '../../src/output/budget.js';
import type { ChargerPricing } from '../../src/output/charge.js';

const pricing = (over: Partial<ChargerPricing> = {}): ChargerPricing => ({
    payPerEvent: true,
    prices: { report: 0.5, 'place-analyzed': 0.01 },
    maxTotalChargeUsd: Infinity,
    chargedUsd: 0,
    ...over,
});

describe('spending limit before acquisition (FR-012, research R4)', () => {
    it('applies no cap without a limit or outside pay-per-event', () => {
        expect(spendingCap(pricing(), 100)).toEqual({ kind: 'none', requested: 100, applied: 100 });
        expect(spendingCap(pricing({ payPerEvent: false, maxTotalChargeUsd: 0.1 }), 100).kind).toBe('none');
    });

    it('applies no cap when the limit covers every requested place', () => {
        expect(spendingCap(pricing({ maxTotalChargeUsd: 1.5 }), 100)).toEqual({
            kind: 'none',
            requested: 100,
            applied: 100,
        });
    });

    it('reduces maxPlaces to the places the limit covers with the report event', () => {
        expect(spendingCap(pricing({ maxTotalChargeUsd: 1 }), 100)).toEqual({
            kind: 'reduced',
            requested: 100,
            applied: 50,
            limitUsd: 1,
        });
    });

    it('stops when the limit covers fewer than 10 places, saying the limit needed', () => {
        const cap = spendingCap(pricing({ maxTotalChargeUsd: 0.55 }), 100);
        expect(cap).toEqual({ kind: 'insufficient', requested: 100, applied: 0, limitUsd: 0.55, requiredUsd: 0.6 });
        if (cap.kind !== 'insufficient') return;
        expect(spendingLimitMessage(cap)).toBe(
            'Your maximum cost per run (0.55 $) does not cover a report with at least 10 places: set it to at least 0.60 $.',
        );
        expect(spendingCap(pricing({ maxTotalChargeUsd: 0.2 }), 100).kind).toBe('insufficient');
    });

    it('treats exactly 10 covered places as enough', () => {
        expect(spendingCap(pricing({ maxTotalChargeUsd: 0.6 }), 100)).toMatchObject({ kind: 'reduced', applied: 10 });
    });

    it('applies no cap on places when places are free, but still needs the report price', () => {
        expect(spendingCap(pricing({ prices: { report: 0.5 }, maxTotalChargeUsd: 1 }), 100).kind).toBe('none');
        expect(spendingCap(pricing({ prices: { report: 0.5 }, maxTotalChargeUsd: 0.4 }), 100).kind).toBe(
            'insufficient',
        );
    });

    it('subtracts what this run already charged (restart)', () => {
        expect(spendingCap(pricing({ maxTotalChargeUsd: 1, chargedUsd: 0.3 }), 100)).toMatchObject({
            kind: 'reduced',
            applied: 20,
        });
    });
});

describe('spending limit with the scraper, search mode (spec 010 FR-006, FR-007, SC-004)', () => {
    const real = (over: Partial<ChargerPricing> = {}): ChargerPricing => ({
        payPerEvent: true,
        prices: { report: 0.05, 'place-analyzed': 0.001 },
        maxTotalChargeUsd: Infinity,
        chargedUsd: 0,
        ...over,
    });
    const search = (terms: number, scraperPricePerPlace: number, scraperMinimumUsd = 0.5): SearchCost => ({
        terms,
        scraperPricePerPlace,
        scraperStartReserveUsd: 0.005,
        scraperMinimumUsd,
        llmReserveUsd: 0.005,
    });
    const budget = (n: number, s: SearchCost) =>
        Math.max(
            Math.floor((scraperPlaces(n, s.terms) * s.scraperPricePerPlace + s.scraperStartReserveUsd) * 1000 + 1e-9) /
                1000,
            s.scraperMinimumUsd,
        );
    const spent = (cap: SpendingCap, p: ChargerPricing, s: SearchCost) =>
        cap.kind === 'insufficient'
            ? 0
            : (p.prices.report ?? 0) +
              cap.applied * (p.prices['place-analyzed'] ?? 0) +
              budget(cap.applied, s) +
              s.llmReserveUsd;

    // SC-004: limits from 0.05 $ to 5 $, 1–3 terms, free-plan and paid prices, listing and fallback prices.
    const cases: [limit: number, terms: number, price: number, maxPlaces: number][] = [
        [0.05, 1, 0.004, 100],
        [0.1, 1, 0.004, 100],
        [0.2, 2, 0.004, 100],
        [0.5, 1, 0.004, 100],
        [0.5, 3, 0.003, 100],
        [1, 2, 0.003, 500],
        [1, 3, 0.002, 1000],
        [2, 1, 0.0015, 1000],
        [5, 3, 0.004, 1000],
        [5, 1, 0.003, 100],
    ];
    for (const [limit, terms, price, maxPlaces] of cases) {
        it(`never exceeds a ${limit} $ limit (${terms} terms, ${price} $ per place, ${maxPlaces} places)`, () => {
            const p = real({ maxTotalChargeUsd: limit });
            const s = search(terms, price);
            const cap = spendingCap(p, maxPlaces, s);
            expect(spent(cap, p, s)).toBeLessThanOrEqual(limit + 1e-9);
            if (cap.kind === 'insufficient') {
                expect(cap.scraper).toBe(true);
                expect(cap.requiredUsd).toBeGreaterThan(limit);
                return;
            }
            expect(cap.applied).toBeGreaterThanOrEqual(10);
            expect(cap.applied).toBeLessThanOrEqual(maxPlaces);
            expect(cap.scraperBudgetUsd).toBe(budget(cap.applied, s));
            expect(cap.scraperBudgetUsd).toBeGreaterThanOrEqual(0.5);
            if (cap.kind === 'reduced') {
                // One more place would not fit.
                const more = { ...cap, applied: cap.applied + 1 };
                expect(spent(more, p, s)).toBeGreaterThan(limit - 1e-9);
            }
        });
    }

    it('reserves at least the scraper minimum of 0.50 $: a 0.50 $ limit is not enough for a new search', () => {
        const low = spendingCap(real({ maxTotalChargeUsd: 0.5 }), 100, search(1, 0.004));
        // 0.05 report + 10 × 0.001 + 0.50 scraper minimum + 0.005 LLM = 0.565 → 0.57.
        expect(low).toEqual({
            kind: 'insufficient',
            requested: 100,
            applied: 0,
            limitUsd: 0.5,
            requiredUsd: 0.57,
            scraper: true,
        });
        if (low.kind !== 'insufficient') return;
        expect(spendingLimitMessage(low)).toBe(
            'Your maximum cost per run (0.50 $) does not cover the Google Maps Scraper run and a report with at least ' +
                '10 places: set it to at least 0.57 $.',
        );
    });

    it('splits by the estimated cost when the scraper has no minimum', () => {
        // 0.05 + n × 0.005 + 0.01 ≤ 0.5 → n = 88.
        expect(spendingCap(real({ maxTotalChargeUsd: 0.5 }), 100, search(1, 0.004, 0))).toMatchObject({
            kind: 'reduced',
            applied: 88,
            scraperBudgetUsd: 0.357,
            reserveUsd: 0.01,
        });
    });

    it('rounds the places to what the scraper really looks for with several terms', () => {
        // 3 terms: the scraper looks for 3 × ⌈n / 3⌉ places.
        const s = search(3, 0.004);
        const cap = spendingCap(real({ maxTotalChargeUsd: 1 }), 1000, s);
        expect(cap.kind).toBe('reduced');
        if (cap.kind !== 'reduced') return;
        expect(0.05 + cap.applied * 0.001 + budget(cap.applied, s) + 0.005).toBeLessThanOrEqual(1);
    });

    it('sets the scraper budget even when the limit covers every place', () => {
        expect(spendingCap(real({ maxTotalChargeUsd: 5 }), 100, search(1, 0.004))).toEqual({
            kind: 'none',
            requested: 100,
            applied: 100,
            scraperPricePerPlace: 0.004,
            scraperBudgetUsd: 0.5,
            reserveUsd: 0.01,
        });
        expect(spendingCap(real({ maxTotalChargeUsd: 5 }), 200, search(1, 0.004))).toMatchObject({
            kind: 'none',
            scraperBudgetUsd: 0.805,
        });
    });

    it('ignores the scraper without a limit or outside pay-per-event', () => {
        expect(spendingCap(real(), 100, search(1, 0.004))).toEqual({ kind: 'none', requested: 100, applied: 100 });
        expect(spendingCap(real({ payPerEvent: false, maxTotalChargeUsd: 0.1 }), 100, search(1, 0.004)).kind).toBe(
            'none',
        );
    });

    it('writes the reduction message with the scraper', () => {
        // 0.05 + n × 0.001 + 0.50 + 0.005 ≤ 0.60 → n = 45.
        const cap = spendingCap(real({ maxTotalChargeUsd: 0.6 }), 100, search(1, 0.004));
        if (cap.kind !== 'reduced') throw new Error('not reduced');
        expect(spendingReducedMessage(cap)).toBe(
            'Maximum places reduced from 100 to 45 so that the Google Maps Scraper run and this report together stay ' +
                'within your maximum cost per run (0.60 $).',
        );
    });
});
