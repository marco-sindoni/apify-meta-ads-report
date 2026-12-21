import { describe, expect, it } from 'vitest';
import { fakeReader, reportFor } from './helpers.js';

describe('business report numbers (spec 015 FR-004, FR-005, FR-008, FR-010, FR-011)', () => {
    it('counts the customer runs of January 2027 as computed by hand', async () => {
        const d = await reportFor(['--from', '2027-01']);
        const r = d.runs!;
        expect(r.customerRuns).toBe(10);
        expect(r.operatorRunsExcluded).toBe(1);
        expect(r.delivered).toBe(8);
        expect(r.outcomes).toEqual([
            ['delivered', 8],
            ['failed', 1],
            ['rejected', 1],
        ]);
        expect(r.avgPlacesAnalyzed).toBeCloseTo(655 / 8, 10);
        expect(d.headline.successRate).toBeCloseTo(0.8, 10);
        expect(d.costs.llmAvgUsd).toBeCloseTo(0.0025, 10);
        expect(d.costs.llmMaxUsd).toBeCloseTo(0.005, 10);
        expect(d.revenue?.events).toEqual({ report: 8, 'place-analyzed': 655 });
        expect(d.revenue?.grossMinUsd).toBeCloseTo(1.288, 10);
        expect(d.revenue?.grossMaxUsd).toBeCloseTo(1.71, 10);
        expect(d.questions?.rows[0]?.date).toBe('2027-01-26');
    });

    it('leaves out the excluded days and says how many runs they had', async () => {
        const d = await reportFor(['--from', '2027-01', '--exclude-days', '2027-01-02..2027-01-05']);
        expect(d.runs?.excludedDayRuns).toBe(4);
        expect(d.runs?.customerRuns).toBe(6);
        expect(d.meta.excludeDays).toEqual(['2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05']);
    });

    it('has no division by zero without customer runs', async () => {
        const d = await reportFor(['--from', '2027-05']);
        expect(d.runs?.customerRuns).toBe(0);
        expect(d.headline.successRate).toBeNull();
        expect(d.costs.llmAvgUsd).toBeNull();
        expect(d.runs?.avgPlacesAnalyzed).toBeNull();
        expect(d.revenue?.grossMaxUsd).toBe(0);
    });

    it('compares with the previous month (December 2026 → January 2027)', async () => {
        const d = await reportFor(['--from', '2027-01']);
        const c = d.headline.comparison!;
        expect(c.customerRuns).toEqual({ previous: 10, current: 10 });
        expect(c.successRate.previous).toBeCloseTo(0.8, 10);
        expect(c.revenueMaxUsd.previous).toBeCloseTo(1.7, 10);
        expect(c.revenueMaxUsd.current).toBeCloseTo(1.71, 10);
    });

    it('compares two months with the two before', async () => {
        const d = await reportFor(['--from', '2027-02', '--to', '2027-03']);
        expect(d.meta.previousFrom).toBe('2026-12');
        expect(d.meta.previousTo).toBe('2027-01');
        expect(d.headline.comparison?.customerRuns).toEqual({ previous: 20, current: 10 });
    });

    it('has no comparison without records in the previous period', async () => {
        expect((await reportFor(['--from', '2026-12'])).headline.comparison).toBeNull();
    });

    it('keeps the Store numbers and notes when the telemetry is missing', async () => {
        const d = await reportFor(['--from', '2027-01'], fakeReader({ failTelemetry: true }));
        expect(d.runs).toBeNull();
        expect(d.headline.customerRuns).toBeNull();
        expect(d.headline.users30Days).toBe(0);
        expect(d.meta.notes.join(' ')).toContain('Telemetria non disponibile');
    });
});
