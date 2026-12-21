import { describe, expect, it } from 'vitest';
import { runDensity } from '../../../src/modules/density/index.js';
import type { RankedZone } from '../../../src/modules/density/schema.js';
import {
    compareZones,
    demandSignal,
    scarcitySignal,
    scoreZone,
    type ZoneFigures,
} from '../../../src/modules/density/score.js';
import { ctx, densityParams, inCell, pharmacy, restaurant } from './helpers.js';

const figures = (offer: number, context: number, reviewsPerPlace: number | null): ZoneFigures => ({
    offer,
    context,
    reviews: reviewsPerPlace === null ? 0 : Math.round(offer * reviewsPerPlace),
    reviewsPerPlace,
    avgRating: null,
});

describe('signals (research R4)', () => {
    it('demand is log2 of reviews per place against the median, clamped to ±2 and mapped to 0–1', () => {
        expect(demandSignal(figures(3, 0, 100), 100)).toBe(0.5);
        expect(demandSignal(figures(3, 0, 200), 100)).toBe(0.75);
        expect(demandSignal(figures(3, 0, 400), 100)).toBe(1);
        expect(demandSignal(figures(3, 0, 10_000), 100)).toBe(1);
        expect(demandSignal(figures(3, 0, 25), 100)).toBe(0);
        expect(demandSignal(figures(3, 0, 0), 100)).toBe(0);
    });

    it('demand is neutral with fewer than 2 offer places or no median', () => {
        expect(demandSignal(figures(1, 5, 5000), 100)).toBe(0.5);
        expect(demandSignal(figures(0, 5, null), 100)).toBe(0.5);
        expect(demandSignal(figures(4, 0, 300), 0)).toBe(0.5);
    });

    it('scarcity compares the zone share with the area share; 1 with no offer', () => {
        expect(scarcitySignal(figures(0, 8, null), 0.5)).toBe(1);
        expect(scarcitySignal(figures(1, 3, 100), 0.5)).toBe(0.5);
        expect(scarcitySignal(figures(2, 2, 100), 0.5)).toBe(0);
        expect(scarcitySignal(figures(4, 0, 100), 0.5)).toBe(0);
    });
});

describe('score and reasons (research R4, FR-011)', () => {
    const contextArea = { contextMode: true, areaShare: 0.5, areaMedian: 100 };
    const demandArea = { contextMode: false, areaShare: 1, areaMedian: 100 };

    it('weighs demand and scarcity 50/50 in context mode', () => {
        expect(scoreZone(figures(0, 6, null), contextArea).score).toBe(75); // 0.5·0.5 + 0.5·1
        expect(scoreZone(figures(3, 3, 400), contextArea).score).toBe(50); // 0.5·1 + 0.5·0
        expect(scoreZone(figures(1, 3, 100), contextArea).score).toBe(50); // 0.5·0.5 + 0.5·0.5
    });

    it('uses demand only otherwise', () => {
        expect(scoreZone(figures(4, 0, 200), demandArea).score).toBe(75);
        expect(scoreZone(figures(4, 0, 100), demandArea).score).toBe(50);
    });

    it('gives the reasons with their numbers', () => {
        expect(scoreZone(figures(0, 6, null), contextArea).reasons).toEqual([
            { code: 'noOffer', label: expect.any(String), values: { context: 6 } },
        ]);
        expect(scoreZone(figures(1, 3, 100), contextArea).reasons).toEqual([
            {
                code: 'lowShare',
                label: expect.any(String),
                values: { offer: 1, context: 3, zoneShare: 0.25, areaShare: 0.5 },
            },
        ]);
        expect(scoreZone(figures(4, 0, 250), demandArea).reasons).toEqual([
            {
                code: 'highDemand',
                label: expect.any(String),
                values: { offer: 4, reviewsPerPlace: 250, areaMedian: 100 },
            },
        ]);
        expect(scoreZone(figures(4, 0, 100), demandArea).reasons).toEqual([]);
    });

    it('labels carry no digits (numbers stay in values)', () => {
        const all = [scoreZone(figures(0, 6, null), contextArea), scoreZone(figures(1, 3, 1000), contextArea)];
        for (const r of all.flatMap((s) => s.reasons)) expect(r.label).not.toMatch(/\d/);
    });

    it('orders by score, then reviews, then grid position', () => {
        const z = (score: number, reviews: number, row: number, col: number) => ({
            score,
            reviews,
            places: 3,
            row,
            col,
        });
        const sorted = [z(50, 10, 2, 1), z(70, 0, 3, 3), z(50, 99, 5, 5), z(50, 10, 1, 4), z(50, 10, 1, 2)].sort(
            compareZones,
        );
        expect(sorted.map((s) => [s.score, s.reviews, s.row, s.col])).toEqual([
            [70, 0, 3, 3],
            [50, 99, 5, 5],
            [50, 10, 1, 2],
            [50, 10, 1, 4],
            [50, 10, 2, 1],
        ]);
    });
});

describe('ranking on built layouts (US1)', () => {
    const many = (reviewsCount: number) => ({ ...pharmacy, reviewsCount });

    it('puts a zone with many restaurants and no pharmacy ahead of zones full of pharmacies', () => {
        const places = [
            ...inCell(0, 0, 3, many(100)),
            ...inCell(0, 0, 3, restaurant),
            ...inCell(2, 0, 4, many(100)),
            ...inCell(2, 0, 2, restaurant),
            ...inCell(4, 0, 6, restaurant),
        ];
        const ranking = runDensity(places, densityParams({ categories: ['farmacia'] }), ctx).tables
            .ranking as RankedZone[];
        expect(ranking[0]?.offer).toBe(0);
        expect(ranking[0]?.reasons.map((r) => r.code)).toEqual(['noOffer']);
        expect(ranking[0]?.underserved).toBe(true);
        expect(ranking.slice(1).every((z) => z.offer > 0)).toBe(true);
    });

    it('ranks the zone with more reviews per place first when offer is equal', () => {
        const places = [
            ...inCell(0, 0, 4, { reviewsCount: 400 }),
            ...inCell(2, 0, 4, { reviewsCount: 100 }),
            ...inCell(4, 0, 4, { reviewsCount: 100 }),
        ];
        const ranking = runDensity(places, densityParams(), ctx).tables.ranking as RankedZone[];
        expect(ranking[0]?.reviewsPerPlace).toBe(400);
        expect(ranking[0]?.reasons.map((r) => r.code)).toEqual(['highDemand']);
        expect(ranking[0]!.score).toBeGreaterThan(ranking[1]!.score);
    });

    it('never ranks a zone below 3 places, however reviewed', () => {
        const places = [
            ...inCell(0, 0, 1, { reviewsCount: 50_000 }),
            ...inCell(2, 0, 4, { reviewsCount: 100 }),
            ...inCell(4, 0, 6, { reviewsCount: 100 }),
        ];
        const result = runDensity(places, densityParams(), ctx);
        const ranking = result.tables.ranking as RankedZone[];
        expect(ranking.map((z) => z.places)).not.toContain(1);
        const lone = (result.tables.zones as { places: number; judgeable: boolean; score: number | null }[]).find(
            (z) => z.places === 1,
        );
        expect(lone).toEqual(expect.objectContaining({ judgeable: false, score: null }));
    });
});
