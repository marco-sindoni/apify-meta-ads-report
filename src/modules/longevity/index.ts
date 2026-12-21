import { z } from 'zod';
import type { Ad } from '../../data/types.js';
import { AD_ROW_COLUMNS, adRow, AdRowSchema, adSelection, AdSelectionSchema } from '../ad-row.js';
import {
    AdvertisersParamSchema,
    NoteSchema,
    TopKParamSchema,
    advertiserOrder,
    byAdvertisers,
    median,
    mergeRepeats,
    repeatsNote,
    share,
} from '../shared.js';
import { defineModule, type ModuleResult, type Note } from '../types.js';

/** Active ads ranked by running time: the ones that probably work (spec 001 FR-013). */

export const LongevityParamsSchema = z.strictObject({
    advertisers: AdvertisersParamSchema,
    minDays: z.number().int().min(0).max(3650).default(0).describe('Only ads running for at least this many days'),
    topK: TopKParamSchema,
});
export type LongevityParams = z.infer<typeof LongevityParamsSchema>;

const ByAdvertiserSchema = z.strictObject({
    advertiser: z.string(),
    activeAds: z.number().int(),
    over30: z.number().int(),
    over90: z.number().int(),
    longestDays: z.number().int(),
    medianDays: z.number(),
});

export const LONGEVITY_METRICS = [
    'activeAds',
    'over30',
    'over90',
    'over30Share',
    'over90Share',
    'longestDays',
    'medianActiveDays',
] as const;

const ResultSchema = z.strictObject({
    tables: z.strictObject({ ads: z.array(AdRowSchema), byAdvertiser: z.array(ByAdvertiserSchema) }),
    selection: z.array(AdSelectionSchema),
    aggregates: z.strictObject({}),
    metrics: z.strictObject(Object.fromEntries(LONGEVITY_METRICS.map((m) => [m, z.number()]))),
    notes: z.array(NoteSchema),
});

const byRunningTime = (a: Ad, b: Ad) =>
    b.daysRunning - a.daysRunning || b.versions - a.versions || a.id.localeCompare(b.id);

export function runLongevity(all: readonly Ad[], params: LongevityParams): ModuleResult {
    const scoped = byAdvertisers(all, params.advertisers);
    const active = scoped.filter((a) => a.active);
    const ranked = active.filter((a) => a.daysRunning >= params.minDays).sort(byRunningTime);
    const notes: Note[] = [];
    if (params.advertisers.length > 0 && scoped.length === 0) {
        notes.push({ code: 'no-matching-advertiser', message: 'No ad belongs to the requested advertisers.' });
    } else if (active.length === 0) {
        notes.push({ code: 'no-active-ads', message: 'None of these ads is still running.' });
    } else if (ranked.length === 0) {
        notes.push({
            code: 'all-filtered-out',
            message: `No running ad has been running for at least ${params.minDays} days.`,
            values: { minDays: params.minDays },
        });
    }
    const rows = mergeRepeats(ranked);
    notes.push(...repeatsNote(rows.repeats));
    const over30 = active.filter((a) => a.daysRunning >= 30).length;
    const over90 = active.filter((a) => a.daysRunning >= 90).length;
    return {
        tables: {
            ads: rows.ads.map((a, i) => adRow(a, i + 1)),
            byAdvertiser: advertiserOrder(active).map((g) => ({
                advertiser: g.name,
                activeAds: g.ads.length,
                over30: g.ads.filter((a) => a.daysRunning >= 30).length,
                over90: g.ads.filter((a) => a.daysRunning >= 90).length,
                longestDays: Math.max(...g.ads.map((a) => a.daysRunning)),
                medianDays: median(g.ads.map((a) => a.daysRunning)),
            })),
        },
        selection: rows.ads.slice(0, params.topK).map((a, i) => adSelection(a, i + 1)),
        aggregates: {},
        metrics: {
            activeAds: active.length,
            over30,
            over90,
            over30Share: share(over30, active.length),
            over90Share: share(over90, active.length),
            longestDays: ranked[0]?.daysRunning ?? 0,
            medianActiveDays: median(active.map((a) => a.daysRunning)),
        },
        notes,
    };
}

export const longevityModule = defineModule<LongevityParams>({
    id: 'longevity',
    title: 'Longest-running ads',
    description:
        'Ads still running, ranked by days running (advertisers keep paying for ads that work), with versions, format, ' +
        'offers, text excerpt, call to action, landing domain and Ad Library link; per advertiser: ads running over 30 ' +
        'and 90 days.',
    questions: [
        'Which competitor ads work best?',
        'Which ads have been running the longest?',
        'What are their evergreen ads?',
    ],
    requires: [],
    paramsSchema: LongevityParamsSchema,
    tables: [
        {
            name: 'ads',
            description: 'Running ads, longest running first, one row per text of an advertiser',
            columns: AD_ROW_COLUMNS,
            summaryColumns: ['rank', 'advertiser', 'daysRunning', 'format', 'versions', 'text', 'libraryUrl'],
            adKey: 'id',
            adColumns: ['rank', 'daysRunning'],
        },
        {
            name: 'byAdvertiser',
            description: 'Running ads per advertiser',
            columns: [
                { name: 'advertiser', description: 'Page name' },
                { name: 'activeAds', description: 'Ads still running', format: 'count' },
                { name: 'over30', description: 'Running for 30 days or more', format: 'count' },
                { name: 'over90', description: 'Running for 90 days or more', format: 'count' },
                { name: 'longestDays', description: 'Longest running days', format: 'count' },
                { name: 'medianDays', description: 'Median running days', format: 'decimal' },
            ],
        },
    ],
    aggregates: [],
    metrics: [
        { name: 'activeAds', description: 'Ads still running', format: 'count' },
        { name: 'over30', description: 'Running ads older than 30 days', format: 'count' },
        { name: 'over90', description: 'Running ads older than 90 days', format: 'count' },
        { name: 'over30Share', description: 'Share 0-1 of running ads older than 30 days', format: 'percent' },
        { name: 'over90Share', description: 'Share 0-1 of running ads older than 90 days', format: 'percent' },
        { name: 'longestDays', description: 'Days of the longest running ad', format: 'count' },
        { name: 'medianActiveDays', description: 'Median running days of running ads', format: 'decimal' },
    ],
    headline: [
        { metric: 'activeAds', label: 'Running ads' },
        { metric: 'longestDays', label: 'Longest run, days' },
        { metric: 'over90Share', label: 'Running for a quarter or more' },
    ],
    resultSchema: ResultSchema as unknown as z.ZodType<ModuleResult>,
    run: runLongevity,
});
