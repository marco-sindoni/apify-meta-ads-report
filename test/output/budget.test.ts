import { describe, expect, it } from 'vitest';
import {
    scraperAds,
    spendingCap,
    spendingLimitMessage,
    spendingReducedMessage,
    type SearchCost,
    type SpendingCap,
} from '../../src/output/budget.js';
import type { ChargerPricing } from '../../src/output/charge.js';

const pricing = (over: Partial<ChargerPricing> = {}): ChargerPricing => ({
    payPerEvent: true,
    prices: { report: 0.5, 'ad-analyzed': 0.01 },
    maxTotalChargeUsd: Infinity,
    chargedUsd: 0,
    ...over,
});

describe('spending limit before acquisition (FR-012, research R4)', () => {
    it('applies no cap without a limit or outside pay-per-event', () => {
        expect(spendingCap(pricing(), 100)).toEqual({ kind: 'none', requested: 100, applied: 100 });
        expect(spendingCap(pricing({ payPerEvent: false, maxTotalChargeUsd: 0.1 }), 100).kind).toBe('none');
    });

    it('applies no cap when the limit covers every requested ad', () => {
        expect(spendingCap(pricing({ maxTotalChargeUsd: 1.5 }), 100)).toEqual({
            kind: 'none',
            requested: 100,
            applied: 100,
        });
    });

    it('reduces the ads to those the limit covers with the report event', () => {
        expect(spendingCap(pricing({ maxTotalChargeUsd: 1 }), 100)).toEqual({
            kind: 'reduced',
            requested: 100,
            applied: 50,
            limitUsd: 1,
        });
    });

    it('stops when the limit covers fewer than 10 ads, saying the limit needed', () => {
        const cap = spendingCap(pricing({ maxTotalChargeUsd: 0.55 }), 100);
        expect(cap).toEqual({ kind: 'insufficient', requested: 100, applied: 0, limitUsd: 0.55, requiredUsd: 0.6 });
        if (cap.kind !== 'insufficient') return;
        expect(spendingLimitMessage(cap)).toBe(
            'Your maximum cost per run (0.55 $) does not cover a report with at least 10 ads: set it to at least 0.60 $.',
        );
        expect(spendingCap(pricing({ maxTotalChargeUsd: 0.2 }), 100).kind).toBe('insufficient');
    });

    it('treats exactly 10 covered ads as enough', () => {
        expect(spendingCap(pricing({ maxTotalChargeUsd: 0.6 }), 100)).toMatchObject({ kind: 'reduced', applied: 10 });
    });

    it('applies no cap on ads when ads are free, but still needs the report price', () => {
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

describe('spending limit with the scraper, search mode', () => {
    const real = (over: Partial<ChargerPricing> = {}): ChargerPricing => ({
        payPerEvent: true,
        prices: { report: 0.1, 'ad-analyzed': 0.002 },
        maxTotalChargeUsd: Infinity,
        chargedUsd: 0,
        ...over,
    });
    const search = (sources: number, over: Partial<SearchCost> = {}): SearchCost => ({
        sources,
        overshootPerSource: 30,
        scraperPricePerAd: 0.00075,
        scraperStartReserveUsd: 0.005,
        scraperMinimumUsd: 0.00075,
        llmReserveUsd: 0.005,
        ...over,
    });
    /** Worst case: the scraper returns the overshoot on every source. */
    const spent = (applied: number, p: ChargerPricing, s: SearchCost) =>
        p.prices.report! +
        applied * p.prices['ad-analyzed']! +
        scraperAds(applied, s.sources, s.overshootPerSource) * s.scraperPricePerAd +
        s.llmReserveUsd;

    it.each([
        [0.05, 1, 100],
        [0.15, 1, 100],
        [0.2, 1, 100],
        [0.3, 3, 150],
        [0.5, 10, 500],
        [1, 5, 1000],
        [5, 10, 2000],
        [5, 1, 100],
    ])('never exceeds a %s $ limit with %i sources and %i ads', (limit, sources, maxAds) => {
        const p = real({ maxTotalChargeUsd: limit });
        const s = search(sources);
        const cap = spendingCap(p, maxAds, s);
        if (cap.kind === 'insufficient') {
            expect(cap.scraper).toBe(true);
            expect(cap.requiredUsd).toBeGreaterThan(limit);
            // The suggested limit is enough.
            expect(spendingCap(real({ maxTotalChargeUsd: cap.requiredUsd }), maxAds, s).kind).toBe('reduced');
            return;
        }
        expect(spent(cap.applied, p, s)).toBeLessThanOrEqual(limit);
        expect(cap.applied).toBeGreaterThanOrEqual(10);
        // The scraper's own limit covers its worst case, so it is never cut halfway.
        expect(cap.scraperBudgetUsd! + 1e-9).toBeGreaterThanOrEqual(
            scraperAds(cap.applied, sources, 30) * s.scraperPricePerAd,
        );
    });

    it('reserves at least the minimum the scraper accepts', () => {
        const cap = spendingCap(real({ maxTotalChargeUsd: 5 }), 100, search(1, { scraperMinimumUsd: 0.5 }));
        expect(cap).toMatchObject({ kind: 'none', applied: 100, scraperBudgetUsd: 0.5 });
    });

    it('ignores the scraper without a limit or outside pay-per-event', () => {
        expect(spendingCap(real(), 100, search(1))).toEqual({ kind: 'none', requested: 100, applied: 100 });
        expect(spendingCap(real({ payPerEvent: false, maxTotalChargeUsd: 0.1 }), 100, search(1)).kind).toBe('none');
    });

    it('writes the reduction message with the scraper', () => {
        const cap = spendingCap(real({ maxTotalChargeUsd: 0.2 }), 100, search(1));
        if (cap.kind !== 'reduced') throw new Error('not reduced');
        expect(spendingReducedMessage(cap)).toMatch(
            /^Maximum ads reduced from 100 to \d+ so that the Meta Ad Library scraper run and .*\(0\.20 \$\)\.$/,
        );
    });
});
