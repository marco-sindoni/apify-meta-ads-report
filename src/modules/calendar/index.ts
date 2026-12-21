import { z } from 'zod';
import type { Ad } from '../../data/types.js';
import { collectedAt } from '../context.js';
import {
    AdvertisersParamSchema,
    NoteSchema,
    TopKParamSchema,
    UntrustedSchema,
    advertiserOrder,
    byAdvertisers,
    daysBefore,
    untrusted,
} from '../shared.js';
import { defineModule, type ModuleContext, type ModuleResult, type Note } from '../types.js';

/** Ads started per month or week: launches and peaks (spec 001 FR-014). */

export const CalendarParamsSchema = z.strictObject({
    advertisers: AdvertisersParamSchema,
    period: z.enum(['month', 'week']).default('month').describe('Length of a period; week for recent launches'),
    topK: TopKParamSchema,
});
export type CalendarParams = z.infer<typeof CalendarParamsSchema>;

/** Periods shown: older ads are counted in `beforeWindow`. */
export const MAX_PERIODS = { month: 12, week: 16 } as const;
/** A period is a peak from this many ads and this multiple of the average. */
export const PEAK = { minAds: 3, timesAverage: 2 } as const;

const PeriodSchema = z.strictObject({
    period: z.string(),
    started: z.number().int(),
    advertisers: z.number().int(),
    stillRunning: z.number().int(),
    peak: z.boolean(),
});
const LaunchSchema = z.strictObject({
    advertiser: z.string(),
    period: z.string(),
    started: z.number().int(),
});
const ByAdvertiserSchema = z.strictObject({
    advertiser: z.string(),
    startedLast30: z.number().int(),
    startedLast90: z.number().int(),
    busiestPeriod: z.string(),
    busiestCount: z.number().int(),
    lastStart: z.string(),
});

export const CALENDAR_METRICS = [
    'adsAnalyzed',
    'startedLast30',
    'startedLast90',
    'busiestPeriodCount',
    'peakCount',
    'beforeWindow',
] as const;

const ResultSchema = z.strictObject({
    tables: z.strictObject({
        periods: z.array(PeriodSchema),
        launches: z.array(LaunchSchema),
        byAdvertiser: z.array(ByAdvertiserSchema),
    }),
    selection: z.array(LaunchSchema.extend({ advertiser: UntrustedSchema })),
    aggregates: z.strictObject({}),
    metrics: z.strictObject(Object.fromEntries(CALENDAR_METRICS.map((m) => [m, z.number()]))),
    notes: z.array(NoteSchema),
});

const DAY = 86_400_000;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** `2026-12` for months; the Monday (`2026-12-14`) for weeks. */
export function periodOf(isoDate: string, period: CalendarParams['period']): string {
    if (period === 'month') return isoDate.slice(0, 7);
    const ms = Date.parse(`${isoDate.slice(0, 10)}T00:00:00Z`);
    return isoDay(ms - ((new Date(ms).getUTCDay() + 6) % 7) * DAY);
}

/** The last `count` periods up to the one of `moment`, oldest first. */
function periodWindow(moment: string, period: CalendarParams['period'], count: number): string[] {
    const last = periodOf(moment, period);
    if (period === 'week') {
        return Array.from({ length: count }, (_, i) => isoDay(Date.parse(last) - (count - 1 - i) * 7 * DAY));
    }
    const [year, month] = last.split('-').map(Number) as [number, number];
    return Array.from({ length: count }, (_, i) =>
        new Date(Date.UTC(year, month - 1 - (count - 1 - i), 1)).toISOString().slice(0, 7),
    );
}

export function runCalendar(all: readonly Ad[], params: CalendarParams, ctx: ModuleContext): ModuleResult {
    const ads = byAdvertisers(all, params.advertisers);
    const now = collectedAt(all, ctx);
    const notes: Note[] = [];
    if (params.advertisers.length > 0 && ads.length === 0) {
        notes.push({ code: 'no-matching-advertiser', message: 'No ad belongs to the requested advertisers.' });
    }

    const window = periodWindow(now, params.period, MAX_PERIODS[params.period]);
    const inWindow = ads.filter((a) => periodOf(a.startDate, params.period) >= window[0]!);
    const beforeWindow = ads.length - inWindow.length;
    const firstUsed = window.findIndex((p) => inWindow.some((a) => periodOf(a.startDate, params.period) === p));
    const shown = firstUsed === -1 ? [] : window.slice(firstUsed);
    const average = shown.length === 0 ? 0 : inWindow.length / shown.length;
    const periods = shown.map((period) => {
        const started = inWindow.filter((a) => periodOf(a.startDate, params.period) === period);
        return {
            period,
            started: started.length,
            advertisers: new Set(started.map((a) => a.advertiserId)).size,
            stillRunning: started.filter((a) => a.active).length,
            peak: started.length >= PEAK.minAds && started.length >= average * PEAK.timesAverage,
        };
    });

    const groups = advertiserOrder(ads);
    const launches = groups
        .flatMap((g) => {
            const counts = new Map<string, number>();
            for (const a of g.ads) {
                const p = periodOf(a.startDate, params.period);
                if (p >= window[0]!) counts.set(p, (counts.get(p) ?? 0) + 1);
            }
            return [...counts].map(([period, started]) => ({ advertiser: g.name, period, started }));
        })
        .sort(
            (a, b) =>
                b.started - a.started || b.period.localeCompare(a.period) || a.advertiser.localeCompare(b.advertiser),
        );

    const byAdvertiser = groups.map((g) => {
        const counts = new Map<string, number>();
        for (const a of g.ads) {
            const p = periodOf(a.startDate, params.period);
            counts.set(p, (counts.get(p) ?? 0) + 1);
        }
        const busiest = [...counts].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0]!;
        return {
            advertiser: g.name,
            startedLast30: g.ads.filter((a) => daysBefore(a.startDate, now) <= 30).length,
            startedLast90: g.ads.filter((a) => daysBefore(a.startDate, now) <= 90).length,
            busiestPeriod: busiest[0],
            busiestCount: busiest[1],
            lastStart: g.ads.reduce((m, a) => (a.startDate > m ? a.startDate : m), ''),
        };
    });

    if (beforeWindow > 0) {
        notes.push({
            code: 'older-ads-outside-calendar',
            message: `${beforeWindow} ads started before the first period shown and are not in the calendar.`,
            values: { count: beforeWindow },
        });
    }
    if (ads.length > 0 && ads.every((a) => a.active)) {
        notes.push({
            code: 'only-active-ads',
            message:
                'Only ads still running were collected: launches of ads already stopped are missing, so past periods are undercounted.',
        });
    }

    return {
        tables: { periods, launches, byAdvertiser },
        selection: launches.slice(0, params.topK).map((l) => ({ ...l, advertiser: untrusted(l.advertiser) })),
        aggregates: {},
        metrics: {
            adsAnalyzed: ads.length,
            startedLast30: ads.filter((a) => daysBefore(a.startDate, now) <= 30).length,
            startedLast90: ads.filter((a) => daysBefore(a.startDate, now) <= 90).length,
            busiestPeriodCount: Math.max(0, ...periods.map((p) => p.started)),
            peakCount: periods.filter((p) => p.peak).length,
            beforeWindow,
        },
        notes,
    };
}

export const calendarModule = defineModule<CalendarParams>({
    id: 'calendar',
    title: 'Launch calendar',
    description:
        'When ads were started, per month or week, in total and per advertiser: launch peaks, recent activity, ' +
        'last start date.',
    questions: ['When do competitors launch new ads?', 'Are they advertising more lately?', 'Any seasonal peaks?'],
    requires: [],
    paramsSchema: CalendarParamsSchema,
    tables: [
        {
            name: 'periods',
            chart: { label: 'period', values: ['started'] },
            description: 'Ads started per period, oldest first',
            columns: [
                { name: 'period', description: 'Month YYYY-MM or Monday of the week' },
                { name: 'started', description: 'Ads started', format: 'count' },
                { name: 'advertisers', description: 'Advertisers starting ads', format: 'count' },
                { name: 'stillRunning', description: 'Of these, still running', format: 'count' },
                { name: 'peak', description: 'Launch peak' },
            ],
        },
        {
            name: 'launches',
            description: 'Ads started per advertiser and period, most first',
            columns: [
                { name: 'advertiser', description: 'Page name' },
                { name: 'period', description: 'Month YYYY-MM or Monday of the week' },
                { name: 'started', description: 'Ads started', format: 'count' },
            ],
            summaryColumns: ['advertiser', 'period', 'started'],
        },
        {
            name: 'byAdvertiser',
            description: 'Recent launches per advertiser',
            columns: [
                { name: 'advertiser', description: 'Page name' },
                { name: 'startedLast30', description: 'Started in the last 30 days', format: 'count' },
                { name: 'startedLast90', description: 'Started in the last 90 days', format: 'count' },
                { name: 'busiestPeriod', description: 'Period with most starts' },
                { name: 'busiestCount', description: 'Ads started in that period', format: 'count' },
                { name: 'lastStart', description: 'Latest start date' },
            ],
        },
    ],
    aggregates: [],
    metrics: [
        { name: 'adsAnalyzed', description: 'Ads analyzed', format: 'count' },
        { name: 'startedLast30', description: 'Ads started in the last 30 days', format: 'count' },
        { name: 'startedLast90', description: 'Ads started in the last 90 days', format: 'count' },
        { name: 'busiestPeriodCount', description: 'Ads started in the busiest period', format: 'count' },
        { name: 'peakCount', description: 'Launch peaks', format: 'count' },
        { name: 'beforeWindow', description: 'Ads older than the calendar', format: 'count' },
    ],
    headline: [
        { metric: 'startedLast30', label: 'Started in the last month' },
        { metric: 'startedLast90', label: 'Started in the last quarter' },
        { metric: 'busiestPeriodCount', label: 'Starts in the busiest period' },
    ],
    resultSchema: ResultSchema as unknown as z.ZodType<ModuleResult>,
    run: runCalendar,
});
