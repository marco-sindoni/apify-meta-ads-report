import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MINIMAL_MAX_TOTAL_CHARGE_USD, TIERS } from '../../scripts/pricing/prices.js';
import {
    END,
    START,
    TARGETS,
    costEstimate,
    costEstimates,
    replaceBlock,
    withTables,
} from '../../scripts/pricing/tables.js';

describe('pricing tables', () => {
    it('matches hand-computed totals for 100 ads on the free plan', () => {
        const search = costEstimate(100, 'search', 'FREE');
        // 0.10 + 100 × 0.002 = 0.30 events; (100 + 30) × 0.00075 + 0.00005 scraper; LLM 10 × 0.0033 + 0.001 start.
        expect(search.eventsUsd).toBeCloseTo(0.3, 6);
        expect(search.scraperUsd).toBeCloseTo(0.09755, 6);
        expect(search.customerTotalUsd).toBeCloseTo(0.43155, 6);
        expect(costEstimate(100, 'dataset', 'FREE').customerTotalUsd).toBeCloseTo(0.334, 6);
    });

    it('matches hand-computed developer margins', () => {
        // GOLD, 20 ads, search: 0.8 × (0.06 + 0.032) − (0.0014 + 0.0001) = 0.0721.
        expect(costEstimate(20, 'search', 'GOLD').operatorNetUsd).toBeCloseTo(0.0721, 6);
        // BRONZE, 500 ads, dataset: 0.8 × 1.10 − 0.0009 = 0.8791.
        expect(costEstimate(500, 'dataset', 'BRONZE').operatorNetUsd).toBeCloseTo(0.8791, 6);
        expect(costEstimate(100, 'search', 'FREE').operatorNetUsd).toBe(0);
    });

    it('keeps the margin positive in all 24 combinations with compute × 3', () => {
        const rows = costEstimates(3);
        expect(rows).toHaveLength(24);
        for (const row of rows.filter((r) => r.tier !== 'FREE')) expect(row.operatorNetUsd).toBeGreaterThan(0);
        // The FREE tier earns nothing but costs the developer nothing either (Apify covers free-plan usage).
        for (const tier of TIERS) expect(costEstimates(3).some((r) => r.tier === tier)).toBe(true);
    });

    it('lets a free-plan customer try 100 ads with a new search for under 1 $', () => {
        expect(costEstimate(100, 'search', 'FREE').customerTotalUsd).toBeLessThan(1);
    });

    it('sets the minimum spending limit to a 10-ad report', () => {
        expect(MINIMAL_MAX_TOTAL_CHARGE_USD).toBe(0.12);
    });

    it('replaces only the marked block', () => {
        const text = `a\n${START}\nold\n${END}\nb`;
        expect(replaceBlock(text, 'new')).toBe(`a\n${START}\nnew\n${END}\nb`);
        expect(() => replaceBlock('no markers', 'x')).toThrow();
    });
});

describe('generated pricing blocks are current', () => {
    for (const target of TARGETS) {
        it(target.file, async () => {
            const path = fileURLToPath(new URL(`../../${target.file}`, import.meta.url));
            const text = readFileSync(path, 'utf8');
            expect(await withTables(path, text, target.block()), 'run npx tsx scripts/pricing/build-tables.ts').toBe(
                text,
            );
        });
    }
});
