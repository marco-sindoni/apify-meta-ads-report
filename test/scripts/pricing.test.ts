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

describe('pricing tables (spec 010 SC-001, SC-002)', () => {
    it('matches hand-computed totals for 100 places on the free plan', () => {
        const search = costEstimate(100, 'search', 'FREE');
        // 0.05 + 100 × 0.002 = 0.25 events; 100 × 0.004 = 0.40 scraper; LLM 10 × 0.0033 + 0.001 start (free-plan rate).
        expect(search.eventsUsd).toBeCloseTo(0.25, 6);
        expect(search.scraperUsd).toBeCloseTo(0.4, 6);
        expect(search.customerTotalUsd).toBeCloseTo(0.684, 6);
        expect(costEstimate(100, 'dataset', 'FREE').customerTotalUsd).toBeCloseTo(0.284, 6);
    });

    it('matches hand-computed developer margins', () => {
        // GOLD, 10 places, search: 0.8 × (0.03 + 0.016) − (0.0014 + 0.0001) = 0.0353.
        expect(costEstimate(10, 'search', 'GOLD').operatorNetUsd).toBeCloseTo(0.0353, 6);
        // BRONZE, 1000 places, dataset: 0.8 × 2.05 − 0.0009 = 1.6391.
        expect(costEstimate(1000, 'dataset', 'BRONZE').operatorNetUsd).toBeCloseTo(1.6391, 6);
        expect(costEstimate(100, 'search', 'FREE').operatorNetUsd).toBe(0);
    });

    it('keeps the margin positive in all 24 combinations with compute × 3 (FR-003)', () => {
        const rows = costEstimates(3);
        expect(rows).toHaveLength(24);
        for (const row of rows.filter((r) => r.tier !== 'FREE')) expect(row.operatorNetUsd).toBeGreaterThan(0);
        // The FREE tier earns nothing but costs the developer nothing either (Apify covers free-plan usage).
        for (const tier of TIERS) expect(costEstimates(3).some((r) => r.tier === tier)).toBe(true);
    });

    it('lets a free-plan customer try 100 places with a new search for under 1 $ (SC-003)', () => {
        expect(costEstimate(100, 'search', 'FREE').customerTotalUsd).toBeLessThan(1);
    });

    it('sets the minimum spending limit to a 10-place report (FR-005)', () => {
        expect(MINIMAL_MAX_TOTAL_CHARGE_USD).toBe(0.07);
    });

    it('replaces only the marked block', () => {
        const text = `a\n${START}\nold\n${END}\nb`;
        expect(replaceBlock(text, 'new')).toBe(`a\n${START}\nnew\n${END}\nb`);
        expect(() => replaceBlock('no markers', 'x')).toThrow();
    });
});

describe('generated pricing blocks are current (research R2)', () => {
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
