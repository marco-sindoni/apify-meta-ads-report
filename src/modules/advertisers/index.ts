import { z } from 'zod';
import type { Ad, AdFormat, Platform } from '../../data/types.js';
import { collectedAt } from '../context.js';
import {
    AdvertisersParamSchema,
    AggregateRowSchema,
    NoteSchema,
    TopKParamSchema,
    UntrustedSchema,
    advertiserOrder,
    byAdvertisers,
    countBy,
    daysBefore,
    median,
    mode,
    share,
    untrusted,
} from '../shared.js';
import { defineModule, type ModuleContext, type ModuleResult, type Note } from '../types.js';

/** Advertisers compared side by side (spec 001 FR-012). */

export const AdvertisersParamsSchema = z.strictObject({ advertisers: AdvertisersParamSchema, topK: TopKParamSchema });
export type AdvertisersParams = z.infer<typeof AdvertisersParamsSchema>;

const RowSchema = z.strictObject({
    rank: z.number().int().min(1),
    advertiser: z.string(),
    advertiserId: z.string(),
    category: z.string().nullable(),
    ads: z.number().int(),
    activeAds: z.number().int(),
    newLast30: z.number().int(),
    medianDays: z.number(),
    maxDays: z.number().int(),
    versions: z.number().int(),
    videoShare: z.number(),
    imageShare: z.number(),
    carouselShare: z.number(),
    dynamicShare: z.number(),
    instagramShare: z.number(),
    facebookShare: z.number(),
    offerShare: z.number(),
    topFormat: z.string().nullable(),
    topCta: z.string().nullable(),
    topDomain: z.string().nullable(),
    euReach: z.number().nullable(),
    igFollowers: z.number().nullable(),
});

const SelectionSchema = z.strictObject({
    rank: z.number().int(),
    advertiser: UntrustedSchema,
    ads: z.number().int(),
    activeAds: z.number().int(),
    newLast30: z.number().int(),
    medianDays: z.number(),
    topFormat: z.string().nullable(),
});

export const ADVERTISERS_METRICS = [
    'adsAnalyzed',
    'advertiserCount',
    'activeAds',
    'newAdsLast30',
    'medianDaysRunning',
    'videoShare',
    'instagramShare',
    'offerShare',
    'topAdvertiserAds',
] as const;

const ResultSchema = z.strictObject({
    tables: z.strictObject({ table: z.array(RowSchema) }),
    selection: z.array(SelectionSchema),
    aggregates: z.strictObject({ formats: z.array(AggregateRowSchema), platforms: z.array(AggregateRowSchema) }),
    metrics: z.strictObject(Object.fromEntries(ADVERTISERS_METRICS.map((m) => [m, z.number()]))),
    notes: z.array(NoteSchema),
});

const formatShare = (ads: readonly Ad[], f: AdFormat) => share(ads.filter((a) => a.format === f).length, ads.length);
const platformShare = (ads: readonly Ad[], p: Platform) =>
    share(ads.filter((a) => a.platforms.includes(p)).length, ads.length);

export function runAdvertisers(all: readonly Ad[], params: AdvertisersParams, ctx: ModuleContext): ModuleResult {
    const ads = byAdvertisers(all, params.advertisers);
    const now = collectedAt(all, ctx);
    const notes: Note[] = [];
    if (params.advertisers.length > 0 && ads.length === 0) {
        notes.push({ code: 'no-matching-advertiser', message: 'No ad belongs to the requested advertisers.' });
    }
    const groups = advertiserOrder(ads);
    const table = groups.map((g, i) => {
        const reach = g.ads.filter((a) => a.euReach !== null);
        return {
            rank: i + 1,
            advertiser: g.name,
            advertiserId: g.id,
            category: mode(g.ads.map((a) => a.advertiserCategory)),
            ads: g.ads.length,
            activeAds: g.ads.filter((a) => a.active).length,
            newLast30: g.ads.filter((a) => daysBefore(a.startDate, now) <= 30).length,
            medianDays: median(g.ads.map((a) => a.daysRunning)),
            maxDays: Math.max(...g.ads.map((a) => a.daysRunning)),
            versions: g.ads.reduce((s, a) => s + a.versions, 0),
            videoShare: formatShare(g.ads, 'video'),
            imageShare: formatShare(g.ads, 'image'),
            carouselShare: formatShare(g.ads, 'carousel'),
            dynamicShare: formatShare(g.ads, 'dynamic'),
            instagramShare: platformShare(g.ads, 'instagram'),
            facebookShare: platformShare(g.ads, 'facebook'),
            offerShare: share(g.ads.filter((a) => a.offers.length > 0).length, g.ads.length),
            topFormat: mode(g.ads.map((a) => a.format)),
            topCta: mode(g.ads.map((a) => a.cta)),
            topDomain: mode(g.ads.map((a) => a.landingDomain)),
            euReach: reach.length === 0 ? null : reach.reduce((s, a) => s + (a.euReach ?? 0), 0),
            igFollowers: mode(g.ads.map((a) => a.igFollowers)),
        };
    });
    if (groups.some((g) => g.ads.length === 1)) {
        notes.push({
            code: 'single-ad-advertisers',
            message: 'Some advertisers have only one ad: their median running time says little.',
            values: { count: groups.filter((g) => g.ads.length === 1).length },
        });
    }
    return {
        tables: { table },
        selection: table.slice(0, params.topK).map((r) => ({
            rank: r.rank,
            advertiser: untrusted(r.advertiser),
            ads: r.ads,
            activeAds: r.activeAds,
            newLast30: r.newLast30,
            medianDays: r.medianDays,
            topFormat: r.topFormat,
        })),
        aggregates: {
            formats: countBy(ads.map((a) => a.format)),
            platforms: countBy(ads.flatMap((a) => a.platforms)),
        },
        metrics: {
            adsAnalyzed: ads.length,
            advertiserCount: groups.length,
            activeAds: ads.filter((a) => a.active).length,
            newAdsLast30: ads.filter((a) => daysBefore(a.startDate, now) <= 30).length,
            medianDaysRunning: median(ads.map((a) => a.daysRunning)),
            videoShare: formatShare(ads, 'video'),
            instagramShare: platformShare(ads, 'instagram'),
            offerShare: share(ads.filter((a) => a.offers.length > 0).length, ads.length),
            topAdvertiserAds: table[0]?.ads ?? 0,
        },
        notes,
    };
}

export const advertisersModule = defineModule<AdvertisersParams>({
    id: 'advertisers',
    title: 'Advertisers compared',
    description:
        'One row per advertiser: ads analyzed, active ads, new ads in the last 30 days, median and longest running days, ' +
        'share of formats (video, image, carousel, dynamic) and platforms, share of ads with an offer, top call to action, ' +
        'main landing domain, EU reach.',
    questions: [
        'Who advertises the most?',
        'How do my competitors compare?',
        'Which formats and platforms do they use?',
        'Who launched new ads recently?',
    ],
    requires: ['platforms'],
    paramsSchema: AdvertisersParamsSchema,
    tables: [
        {
            name: 'table',
            description: 'Advertisers by number of ads analyzed',
            columns: [
                { name: 'rank', description: 'Position, 1 = most ads', format: 'count' },
                { name: 'advertiser', description: 'Page name' },
                { name: 'ads', description: 'Ads analyzed', format: 'count' },
                { name: 'activeAds', description: 'Ads still running', format: 'count' },
                { name: 'newLast30', description: 'Ads started in the last 30 days', format: 'count' },
                { name: 'medianDays', description: 'Median running days', format: 'decimal' },
                { name: 'maxDays', description: 'Longest running days', format: 'count' },
                { name: 'versions', description: 'Ad versions in total', format: 'count' },
                { name: 'videoShare', description: 'Share 0-1 of video ads', format: 'percent' },
                { name: 'imageShare', description: 'Share 0-1 of image ads', format: 'percent' },
                { name: 'carouselShare', description: 'Share 0-1 of carousel ads', format: 'percent' },
                { name: 'dynamicShare', description: 'Share 0-1 of dynamic (catalog) ads', format: 'percent' },
                { name: 'instagramShare', description: 'Share 0-1 of ads on Instagram', format: 'percent' },
                { name: 'facebookShare', description: 'Share 0-1 of ads on Facebook', format: 'percent' },
                { name: 'offerShare', description: 'Share 0-1 of ads with an offer', format: 'percent' },
                { name: 'topFormat', description: 'Most used format' },
                { name: 'topCta', description: 'Most used call to action' },
                { name: 'topDomain', description: 'Main landing domain' },
                { name: 'euReach', description: 'EU/UK reach summed over ads, or null', format: 'count' },
                { name: 'igFollowers', description: 'Instagram followers, or null', format: 'count' },
                { name: 'category', description: 'Page category' },
                { name: 'advertiserId', description: 'Facebook page id' },
            ],
            summaryColumns: ['rank', 'advertiser', 'ads', 'activeAds', 'newLast30', 'medianDays', 'topDomain'],
        },
    ],
    aggregates: ['formats', 'platforms'],
    metrics: [
        { name: 'adsAnalyzed', description: 'Ads analyzed', format: 'count' },
        { name: 'advertiserCount', description: 'Advertisers', format: 'count' },
        { name: 'activeAds', description: 'Ads still running', format: 'count' },
        { name: 'newAdsLast30', description: 'Ads started in the last 30 days', format: 'count' },
        { name: 'medianDaysRunning', description: 'Median running days of all ads', format: 'decimal' },
        { name: 'videoShare', description: 'Share 0-1 of video ads', format: 'percent' },
        { name: 'instagramShare', description: 'Share 0-1 of ads on Instagram', format: 'percent' },
        { name: 'offerShare', description: 'Share 0-1 of ads with an offer', format: 'percent' },
        { name: 'topAdvertiserAds', description: 'Ads of the advertiser with the most ads', format: 'count' },
    ],
    headline: [
        { metric: 'advertiserCount', label: 'Advertisers' },
        { metric: 'adsAnalyzed', label: 'Ads analyzed' },
        { metric: 'activeAds', label: 'Running now' },
        { metric: 'newAdsLast30', label: 'New in the last month' },
    ],
    resultSchema: ResultSchema as unknown as z.ZodType<ModuleResult>,
    run: runAdvertisers,
});
