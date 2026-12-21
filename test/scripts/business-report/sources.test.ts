import { describe, expect, it } from 'vitest';
import { parseReportArgs } from '../../../scripts/business-report/args.js';
import { loadSources, parseActor, parseUsage, SourceError } from '../../../scripts/business-report/sources.js';
import { actorJson, actorWithRunStats, fakeReader, limitsJson, NOW, usageJson } from './helpers.js';

describe('business report sources (spec 015 FR-002, research R1)', () => {
    it('reads the real actor answer: stats and the active pay-per-event price', () => {
        const actor = parseActor(actorJson(), NOW);
        expect(actor.stats.totalUsers).toBe(1);
        expect(actor.stats.publicActorRunStats30Days).toBeUndefined();
        expect(actor.pricing?.apifyMarginPercentage).toBe(0.2);
        expect(actor.pricing?.events.report?.tiers).toMatchObject({ FREE: 0.05, GOLD: 0.03 });
        expect(actor.pricing?.events['place-analyzed']?.tiers).toMatchObject({ FREE: 0.002, GOLD: 0.0016 });
    });

    it('reads the run stats of the last 30 days when Apify has them', () => {
        expect(parseActor(actorWithRunStats(), NOW).stats.publicActorRunStats30Days).toEqual({
            SUCCEEDED: 40,
            FAILED: 3,
            ABORTED: 1,
            'TIMED-OUT': 1,
            TOTAL: 45,
        });
    });

    it('accepts Date objects as apify-client returns them, and ignores unknown fields', () => {
        const json = actorJson() as { stats: Record<string, unknown> };
        json.stats.lastRunStartedAt = new Date('2026-12-20T14:08:22.210Z');
        json.stats.somethingNew = 'x';
        expect(parseActor(json, NOW).stats.lastRunStartedAt).toBe('2026-12-20T14:08:22.210Z');
    });

    it('has no price when the pay-per-event price starts in the future or is missing', () => {
        const json = actorJson() as { pricingInfos: { startedAt: string }[] };
        json.pricingInfos[0]!.startedAt = '2030-01-01T00:00:00Z';
        expect(parseActor(json, NOW).pricing).toBeNull();
        expect(parseActor({ stats: {} }, NOW).pricing).toBeNull();
    });

    it('reads the account usage, largest service first, with the monthly limit', () => {
        const usage = parseUsage(usageJson(), limitsJson());
        expect(usage.totalUsd).toBeCloseTo(5.3057, 3);
        expect(usage.maxMonthlyUsageUsd).toBe(6);
        expect(usage.services[0]?.[0]).toBe('PAID_ACTORS_PER_EVENT');
        expect(usage.cycleStart).toBe('2026-12-13T00:00:00.000Z');
    });

    it('reads the telemetry of the period and of the previous one; a missing month is not an error', async () => {
        const reader = fakeReader();
        const args = parseReportArgs(['--from', '2027-01'], NOW);
        const sources = await loadSources(reader, args, NOW);
        expect(reader.monthsAsked).toEqual([['2026-12', '2027-01']]);
        expect(sources.records).toHaveLength(11);
        expect(sources.previousRecords).toHaveLength(11);
        const early = await loadSources(fakeReader(), parseReportArgs(['--from', '2026-12'], NOW), NOW);
        expect(early.previousRecords).toEqual([]);
    });

    it('stops with a source error when the actor cannot be read', async () => {
        const args = parseReportArgs(['--from', '2027-01'], NOW);
        await expect(loadSources(fakeReader({ failActor: true }), args, NOW)).rejects.toBeInstanceOf(SourceError);
        await expect(loadSources(fakeReader({ actor: { stats: 'x' } }), args, NOW)).rejects.toBeInstanceOf(SourceError);
    });

    it('goes on with a note when usage or telemetry cannot be read', async () => {
        const args = parseReportArgs(['--from', '2027-01'], NOW);
        const sources = await loadSources(fakeReader({ failUsage: true, failTelemetry: true }), args, NOW);
        expect(sources.usage).toBeNull();
        expect(sources.records).toBeNull();
        expect(sources.notes).toHaveLength(2);
    });
});
