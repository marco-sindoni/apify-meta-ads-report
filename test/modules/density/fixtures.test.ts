import { describe, expect, it } from 'vitest';
import type { AggregateRow } from '../../../src/modules/types.js';
import { runDensity } from '../../../src/modules/density/index.js';
import { DensityResultSchema, type RankedZone, type Zone } from '../../../src/modules/density/schema.js';
import { milano, newYork } from '../helpers.js';
import { densityParams } from './helpers.js';

const run = (r: ReturnType<typeof milano>, categories: string[] = []) =>
    runDensity(r.places, densityParams({ categories }), { profile: r.quality.profile });

describe('density on the real fixtures (SC-001)', () => {
    for (const [name, load] of [
        ['Milano', milano],
        ['New York', newYork],
    ] as const) {
        it(`${name}: every place in exactly one zone, sums match, schema valid, deterministic`, () => {
            const r = load();
            const result = run(r);
            expect(() => DensityResultSchema.parse(result)).not.toThrow();
            const zones = result.tables.zones as Zone[];
            expect(zones.reduce((s, z) => s + z.places, 0)).toBe(r.places.length);
            expect(new Set(zones.map((z) => z.ref)).size).toBe(zones.length);
            const placeZones = result.tables.placeZones as { id: string; zone: string | null }[];
            expect(placeZones).toHaveLength(r.places.length);
            expect(placeZones.every((p) => p.zone !== null && zones.some((z) => z.ref === p.zone))).toBe(true);
            expect(run(r)).toEqual(result);
        });
    }

    it('Milano with "Farmacia": context mode, pharmacies are the offer, ranking ordered by score', () => {
        const result = run(milano(), ['Farmacia']);
        expect(result.metrics.offerPlaces).toBe(50);
        expect(result.metrics.contextPlaces).toBe(50);
        expect(result.metrics.areaShare).toBe(0.5);
        expect(result.notes.map((n) => n.code)).not.toContain('no-context');
        const ranking = result.tables.ranking as RankedZone[];
        expect(ranking.length).toBeGreaterThanOrEqual(2);
        expect(ranking.map((z) => z.score)).toEqual([...ranking.map((z) => z.score)].sort((a, b) => b - a));
        expect(ranking.flatMap((z) => z.reasons.map((x) => x.code))).toContain('lowShare');
    });

    it('New York: one category, demand only with the no-context note, names with neighborhoods', () => {
        const result = run(newYork());
        expect(result.notes.map((n) => n.code)).toEqual(expect.arrayContaining(['relative-measure', 'no-context']));
        const ranking = result.tables.ranking as RankedZone[];
        expect(ranking[0]?.label).toMatch(/Manhattan/);
        expect(ranking.every((z) => z.places >= 3)).toBe(true);
    });

    it('zones table and byZone (US2): Milano top zone in 20124, byZone the 10 zones with most offer', () => {
        const result = run(milano());
        const zones = result.tables.zones as Zone[];
        const top = [...zones].sort((a, b) => b.places - a.places)[0];
        expect(top?.label).toMatch(/^20124/);
        const byZone = result.aggregates.byZone as AggregateRow[];
        expect(byZone).toHaveLength(10);
        expect(byZone[0]?.count).toBe(top?.offer);
        expect(byZone.map((r) => r.count)).toEqual([...byZone.map((r) => r.count)].sort((a, b) => b - a));
        expect(byZone.every((r) => typeof r.label === 'object')).toBe(true);
    });
});
