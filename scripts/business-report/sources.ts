/**
 * Read-only sources of the business report (spec 015 FR-002, research R1, data-model.md ActorSnapshot, AccountUsage).
 * Every API answer is validated; unknown fields are ignored. No writes, no runs, no LLM.
 */
import { readFileSync } from 'node:fs';
import { ApifyClient } from 'apify-client';
import { z } from 'zod';
import { DEFAULT_TELEMETRY_PREFIX, type TelemetryRecord } from '../../src/telemetry/index.js';
import { monthsBetween, readFromApify, recordsOfPeriod } from '../telemetry-report.js';
import { previousPeriod, type ReportArgs } from './args.js';

export const ACTOR_ID = 'appgrove~google-maps-market-report';

const count = z.number().int().nonnegative();
/** apify-client turns dates into Date objects; the raw API and the fixtures have strings. */
const isoDate = z.union([z.string(), z.date()]).transform((d) => (typeof d === 'string' ? d : d.toISOString()));

const RunStatsSchema = z.object({
    SUCCEEDED: count.default(0),
    FAILED: count.default(0),
    ABORTED: count.default(0),
    'TIMED-OUT': count.default(0),
    TOTAL: count.default(0),
});

export const ActorStatsSchema = z.object({
    totalUsers: count.default(0),
    totalUsers7Days: count.default(0),
    totalUsers30Days: count.default(0),
    totalUsers90Days: count.default(0),
    totalRuns: count.default(0),
    lastRunStartedAt: isoDate.nullish(),
    actorReviewCount: count.default(0),
    actorReviewRating: z.number().default(0),
    bookmarkCount: count.default(0),
    publicActorRunStats30Days: RunStatsSchema.nullish(),
});
export type ActorStats = z.infer<typeof ActorStatsSchema>;

const PricingInfoSchema = z.object({
    pricingModel: z.string(),
    startedAt: isoDate.nullish(),
    apifyMarginPercentage: z.number().min(0).max(1).default(0.2),
    pricingPerEvent: z
        .object({
            actorChargeEvents: z.record(
                z.string(),
                z.object({
                    eventTitle: z.string().default(''),
                    eventPriceUsd: z.number().nullish(),
                    eventTieredPricingUsd: z
                        .record(z.string(), z.object({ tieredEventPriceUsd: z.number() }))
                        .nullish(),
                }),
            ),
        })
        .nullish(),
});

export interface EventPricing {
    title: string;
    /** Tier name → price in USD; a flat price is the single tier "ALL". */
    tiers: Record<string, number>;
}

export interface Pricing {
    events: Record<string, EventPricing>;
    apifyMarginPercentage: number;
}

export interface ActorSnapshot {
    stats: ActorStats;
    /** null when the actor has no active pay-per-event price. */
    pricing: Pricing | null;
}

const ActorSchema = z.object({
    stats: ActorStatsSchema,
    pricingInfos: z.array(PricingInfoSchema).nullish(),
});

/** Stats and the active pay-per-event price (the last one already started). */
export function parseActor(json: unknown, now: Date = new Date()): ActorSnapshot {
    const actor = ActorSchema.parse(json);
    const active = (actor.pricingInfos ?? [])
        .filter((p) => p.pricingModel === 'PAY_PER_EVENT' && p.pricingPerEvent)
        .filter((p) => !p.startedAt || Date.parse(p.startedAt) <= now.getTime())
        .at(-1);
    if (!active?.pricingPerEvent) return { stats: actor.stats, pricing: null };
    const events: Record<string, EventPricing> = {};
    for (const [name, e] of Object.entries(active.pricingPerEvent.actorChargeEvents)) {
        const tiers = e.eventTieredPricingUsd
            ? Object.fromEntries(Object.entries(e.eventTieredPricingUsd).map(([t, p]) => [t, p.tieredEventPriceUsd]))
            : e.eventPriceUsd != null
              ? { ALL: e.eventPriceUsd }
              : {};
        events[name] = { title: e.eventTitle, tiers };
    }
    return { stats: actor.stats, pricing: { events, apifyMarginPercentage: active.apifyMarginPercentage } };
}

export interface AccountUsage {
    cycleStart: string;
    cycleEnd: string;
    totalUsd: number;
    /** Service → USD in the cycle, largest first. */
    services: [string, number][];
    maxMonthlyUsageUsd: number | null;
}

const UsageSchema = z.object({
    usageCycle: z.object({ startAt: isoDate, endAt: isoDate }),
    monthlyServiceUsage: z
        .record(
            z.string(),
            z.object({ baseAmountUsd: z.number().default(0), amountAfterVolumeDiscountUsd: z.number().nullish() }),
        )
        .default({}),
    totalUsageCreditsUsdAfterVolumeDiscount: z.number(),
});

const LimitsSchema = z.object({
    limits: z.object({ maxMonthlyUsageUsd: z.number().nullish() }).default({}),
});

export function parseUsage(usage: unknown, limits: unknown): AccountUsage {
    const u = UsageSchema.parse(usage);
    const l = LimitsSchema.safeParse(limits);
    return {
        cycleStart: u.usageCycle.startAt,
        cycleEnd: u.usageCycle.endAt,
        totalUsd: u.totalUsageCreditsUsdAfterVolumeDiscount,
        services: Object.entries(u.monthlyServiceUsage)
            .map(([name, s]): [string, number] => [name, s.amountAfterVolumeDiscountUsd ?? s.baseAmountUsd])
            .sort((a, b) => b[1] - a[1]),
        maxMonthlyUsageUsd: l.success ? (l.data.limits.maxMonthlyUsageUsd ?? null) : null,
    };
}

/** What the command reads from Apify; simulated in the tests. */
export interface ApifyReader {
    actor(): Promise<unknown>;
    usage(): Promise<unknown>;
    limits(): Promise<unknown>;
    /** Items of the telemetry datasets of these months; a missing month is skipped. */
    telemetry(months: readonly string[]): Promise<unknown[]>;
}

export function apifyReader(token: string, prefix = DEFAULT_TELEMETRY_PREFIX): ApifyReader {
    const client = new ApifyClient({ token });
    return {
        actor: async () => {
            const actor = await client.actor(ACTOR_ID).get();
            if (!actor) throw new SourceError(`Actor ${ACTOR_ID} not found or not readable with this token`);
            return actor;
        },
        usage: () => client.user('me').monthlyUsage(),
        limits: () => client.user('me').limits(),
        telemetry: (months) => readFromApify(client, prefix, months),
    };
}

/** A source that cannot be read: the command stops with exit code 2 and writes nothing. */
export class SourceError extends Error {
    override name = 'SourceError';
}

export interface Sources {
    actor: ActorSnapshot;
    usage: AccountUsage | null;
    /** null when the telemetry could not be read at all. */
    records: TelemetryRecord[] | null;
    previousRecords: TelemetryRecord[] | null;
    invalidRecords: number;
    notes: string[];
}

export async function loadSources(reader: ApifyReader, args: ReportArgs, now: Date = new Date()): Promise<Sources> {
    let actorJson: unknown;
    try {
        actorJson = await reader.actor();
    } catch (error) {
        if (error instanceof SourceError) throw error;
        throw new SourceError(`Cannot read the actor (token missing, refused or offline): ${(error as Error).name}`);
    }
    let actor: ActorSnapshot;
    try {
        actor = parseActor(actorJson, now);
    } catch {
        throw new SourceError('The actor answer has an unexpected shape');
    }
    const notes: string[] = [];

    let usage: AccountUsage | null = null;
    try {
        usage = parseUsage(await reader.usage(), await reader.limits().catch(() => null));
    } catch {
        notes.push("Consumi dell'account non disponibili.");
    }

    const prev = previousPeriod(args.from, args.to);
    let items: unknown[] | null = null;
    try {
        items = args.telemetryFile
            ? (JSON.parse(readFileSync(args.telemetryFile, 'utf8')) as unknown[])
            : await reader.telemetry(monthsBetween(prev.from, args.to));
    } catch {
        notes.push('Telemetria non disponibile: le sezioni che ne dipendono sono vuote.');
    }
    if (!items) return { actor, usage, records: null, previousRecords: null, invalidRecords: 0, notes };
    const current = recordsOfPeriod(items, args.from, args.to);
    const previous = recordsOfPeriod(items, prev.from, prev.to);
    return {
        actor,
        usage,
        records: current.records,
        previousRecords: previous.records,
        invalidRecords: current.invalid,
        notes,
    };
}
