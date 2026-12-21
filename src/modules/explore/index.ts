import { z } from 'zod';
import { AdFormatSchema, AngleCodeSchema, OfferCodeSchema, PlatformSchema, type Ad } from '../../data/types.js';
import { AD_ROW_COLUMNS, adRow, AdRowSchema, adSelection, AdSelectionSchema } from '../ad-row.js';
import {
    AdvertisersParamSchema,
    AggregateRowSchema,
    NoteSchema,
    TopKParamSchema,
    UntrustedSchema,
    byAdvertisers,
    median,
    mergeRepeats,
    repeatsNote,
    share,
    untrusted,
} from '../shared.js';
import {
    COMPLETE_COLLECTION,
    defineModule,
    type ModuleContext,
    type ModuleResult,
    type Note,
    type UntrustedText,
} from '../types.js';

/** Generic filter, group and sort over the ads, for questions no other module answers (spec 001 FR-017). */

export const GROUP_BY = [
    'none',
    'advertiser',
    'format',
    'platform',
    'offer',
    'angle',
    'cta',
    'domain',
    'startMonth',
] as const;
export type GroupBy = (typeof GROUP_BY)[number];
const SORT_BY = ['daysRunning', 'startDate', 'versions', 'euReach'] as const;

const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'use YYYY-MM-DD');
const unique = <T>(list: readonly T[]) => new Set(list).size === list.length;
const noRepeat = { message: 'values must not repeat' };

export const ExploreParamsSchema = z
    .strictObject({
        advertisers: AdvertisersParamSchema,
        status: z.enum(['any', 'running', 'stopped']).default('any'),
        formats: z.array(AdFormatSchema).refine(unique, noRepeat).optional(),
        platforms: z.array(PlatformSchema).refine(unique, noRepeat).optional().describe('Shown on any of these'),
        offers: z.array(OfferCodeSchema).refine(unique, noRepeat).optional().describe('With any of these offers'),
        angles: z.array(AngleCodeSchema).refine(unique, noRepeat).optional().describe('With any of these angles'),
        startedFrom: IsoDate.optional().describe('Started on or after, YYYY-MM-DD'),
        startedTo: IsoDate.optional().describe('Started on or before, YYYY-MM-DD'),
        minDays: z.number().int().min(0).max(3650).optional().describe('Running for at least this many days'),
        textContains: z.string().trim().min(2).max(60).optional().describe('Word or phrase in the ad text'),
        groupBy: z.enum(GROUP_BY).default('none').describe('none = list of ads'),
        sortBy: z.enum(SORT_BY).default('daysRunning').describe('Order of the ad list'),
        order: z.enum(['desc', 'asc']).default('desc'),
        topK: TopKParamSchema,
    })
    .superRefine((p, ctx) => {
        if (p.startedFrom && p.startedTo && p.startedFrom > p.startedTo) {
            ctx.addIssue({ code: 'custom', path: ['startedTo'], message: 'startedTo must not be before startedFrom' });
        }
    });
export type ExploreParams = z.infer<typeof ExploreParamsSchema>;

/** Groups kept in the table; the rest is counted in a note. */
export const MAX_GROUPS = 50;

const GroupSchema = z.strictObject({
    rank: z.number().int(),
    /** What the label is a code of, so the page can translate it; "text" for scraped names and months. */
    kind: z.enum(['format', 'platform', 'offer', 'angle', 'text']),
    label: z.string(),
    ads: z.number().int(),
    share: z.number(),
    activeAds: z.number().int(),
    medianDays: z.number(),
    advertisers: z.number().int(),
});
const GroupSelectionSchema = GroupSchema.extend({ label: z.union([z.string(), UntrustedSchema]) });

export const EXPLORE_METRICS = [
    'adsAnalyzed',
    'matchedAds',
    'matchedShare',
    'matchedAdvertisers',
    'medianDays',
    'groupCount',
] as const;

const ResultSchema = z.strictObject({
    tables: z.strictObject({
        groups: z.array(GroupSchema),
        ads: z.array(AdRowSchema),
        matches: z.array(z.strictObject({ id: z.string(), matched: z.boolean() })),
    }),
    selection: z.array(z.union([AdSelectionSchema, GroupSelectionSchema])),
    aggregates: z.strictObject({ byGroup: z.array(AggregateRowSchema.extend({ kind: z.string() })) }),
    metrics: z.strictObject(Object.fromEntries(EXPLORE_METRICS.map((m) => [m, z.number()]))),
    notes: z.array(NoteSchema),
});

const any = <T>(wanted: readonly T[] | undefined, has: readonly T[]) =>
    wanted === undefined || wanted.length === 0 || wanted.some((w) => has.includes(w));

export function filterAds(ads: readonly Ad[], p: ExploreParams): Ad[] {
    const needle = p.textContains?.toLowerCase();
    return byAdvertisers(ads, p.advertisers).filter(
        (a) =>
            (p.status === 'any' || a.active === (p.status === 'running')) &&
            any(p.formats, [a.format]) &&
            any(p.platforms, a.platforms) &&
            any(p.offers, a.offers) &&
            any(p.angles, a.angles) &&
            (p.startedFrom === undefined || a.startDate >= p.startedFrom) &&
            (p.startedTo === undefined || a.startDate <= p.startedTo) &&
            (p.minDays === undefined || a.daysRunning >= p.minDays) &&
            (needle === undefined || `${a.title ?? ''} ${a.text ?? ''}`.toLowerCase().includes(needle)),
    );
}

/** Values an ad is grouped under: several for multi-value fields, none when the field is empty. */
const GROUP_VALUES: Record<Exclude<GroupBy, 'none'>, (a: Ad) => readonly string[]> = {
    advertiser: (a) => [a.advertiserName],
    format: (a) => [a.format],
    platform: (a) => a.platforms,
    offer: (a) => a.offers,
    angle: (a) => a.angles,
    cta: (a) => (a.cta === null ? [] : [a.cta]),
    domain: (a) => (a.landingDomain === null ? [] : [a.landingDomain]),
    startMonth: (a) => [a.startDate.slice(0, 7)],
};
const CODED_GROUPS = ['format', 'platform', 'offer', 'angle'] as const;
const kindOf = (groupBy: GroupBy) => CODED_GROUPS.find((g) => g === groupBy) ?? 'text';
const SCRAPED_GROUPS: ReadonlySet<GroupBy> = new Set(['advertiser', 'cta', 'domain']);
const MULTI_VALUE: ReadonlySet<GroupBy> = new Set(['platform', 'offer', 'angle']);

function groupAds(matched: readonly Ad[], groupBy: Exclude<GroupBy, 'none'>) {
    const groups = new Map<string, Ad[]>();
    let empty = 0;
    for (const a of matched) {
        const values = GROUP_VALUES[groupBy](a);
        if (values.length === 0) empty += 1;
        for (const v of values) groups.set(v, [...(groups.get(v) ?? []), a]);
    }
    const rows = [...groups]
        .map(([label, ads]) => ({
            label,
            ads: ads.length,
            share: share(ads.length, matched.length),
            activeAds: ads.filter((a) => a.active).length,
            medianDays: median(ads.map((a) => a.daysRunning)),
            advertisers: new Set(ads.map((a) => a.advertiserId)).size,
        }))
        // Months read as a timeline; everything else by size.
        .sort((a, b) =>
            groupBy === 'startMonth' ? a.label.localeCompare(b.label) : b.ads - a.ads || a.label.localeCompare(b.label),
        );
    return { rows, empty };
}

function compareAds(p: ExploreParams) {
    const sign = p.order === 'desc' ? -1 : 1;
    return (a: Ad, b: Ad): number => {
        const x = a[p.sortBy];
        const y = b[p.sortBy];
        // Missing values always last.
        if (x === null || y === null) return x === y ? a.id.localeCompare(b.id) : x === null ? 1 : -1;
        const d = typeof x === 'string' ? x.localeCompare(String(y)) : x - Number(y);
        return d !== 0 ? sign * d : a.id.localeCompare(b.id);
    };
}

export function runExplore(all: readonly Ad[], params: ExploreParams, ctx: ModuleContext): ModuleResult {
    const matched = filterAds(all, params);
    const collection = ctx.collection ?? COMPLETE_COLLECTION;
    const notes: Note[] = [];
    if (matched.length === 0) notes.push({ code: 'no-match', message: 'No ad matches the filters.' });

    const grouping = params.groupBy === 'none' ? null : groupAds(matched, params.groupBy);
    const groups = (grouping?.rows ?? [])
        .slice(0, MAX_GROUPS)
        .map((r, i) => ({ rank: i + 1, kind: kindOf(params.groupBy), ...r }));
    const { ads: sorted, repeats } = mergeRepeats(
        params.groupBy === 'none' ? [...matched].sort(compareAds(params)) : [],
    );
    notes.push(...repeatsNote(repeats));
    if (grouping && MULTI_VALUE.has(params.groupBy) && groups.length > 0) {
        notes.push({
            code: 'multi-value-groups',
            message: 'An ad can belong to several groups, so the groups can add up to more than the matching ads.',
        });
    }
    if (grouping && grouping.empty > 0) {
        notes.push({
            code: 'ads-without-group',
            message: `${grouping.empty} matching ads have no value for this grouping.`,
            values: { count: grouping.empty },
        });
    }
    if (grouping && grouping.rows.length > MAX_GROUPS) {
        notes.push({
            code: 'groups-cut',
            message: `Only the first ${MAX_GROUPS} of ${grouping.rows.length} groups are shown.`,
            values: { shown: MAX_GROUPS, total: grouping.rows.length },
        });
    }
    if (collection.truncatedByLimit > 0 || collection.searchLimitReached) {
        notes.push({
            code: 'collection-incomplete',
            message: 'The ad limit was reached: counts and shares cover only the ads collected.',
        });
    }

    const label = (s: string): string | UntrustedText => (SCRAPED_GROUPS.has(params.groupBy) ? untrusted(s) : s);
    const matchedIds = new Set(matched.map((a) => a.id));
    return {
        tables: {
            groups,
            ads: sorted.map((a, i) => adRow(a, i + 1)),
            matches: all.map((a) => ({ id: a.id, matched: matchedIds.has(a.id) })),
        },
        selection:
            params.groupBy === 'none'
                ? sorted.slice(0, params.topK).map((a, i) => adSelection(a, i + 1))
                : groups.slice(0, params.topK).map((g) => ({ ...g, label: label(g.label) })),
        aggregates: {
            byGroup: groups.map((g) => ({ key: g.label, kind: g.kind, label: label(g.label), count: g.ads })),
        },
        metrics: {
            adsAnalyzed: all.length,
            matchedAds: matched.length,
            matchedShare: share(matched.length, all.length),
            matchedAdvertisers: new Set(matched.map((a) => a.advertiserId)).size,
            medianDays: median(matched.map((a) => a.daysRunning)),
            groupCount: groups.length,
        },
        notes,
    };
}

export const exploreModule = defineModule<ExploreParams>({
    id: 'explore',
    title: 'Explore: filter, group, sort',
    description:
        'Fallback for simple questions no other module answers: filter ads, list them or group them by one field. ' +
        'Never instead of the other modules.',
    questions: ['Which video ads mention free shipping?', 'Ads started in November?', 'Ads per format?'],
    requires: [],
    inDefaultReport: false,
    paramsSchema: ExploreParamsSchema,
    tables: [
        {
            name: 'groups',
            description: 'Groups, most ads first (months in order)',
            columns: [
                { name: 'label', description: 'Group' },
                { name: 'ads', description: 'Ads', format: 'count' },
                { name: 'share', description: 'Share 0-1 of matching ads', format: 'percent' },
                { name: 'activeAds', description: 'Still running', format: 'count' },
                { name: 'medianDays', description: 'Median running days', format: 'decimal' },
                { name: 'advertisers', description: 'Advertisers', format: 'count' },
                { name: 'rank', description: 'Position', format: 'count' },
            ],
            summaryColumns: ['rank', 'label', 'ads', 'share'],
            emptyByDesign: true,
        },
        {
            name: 'ads',
            description: 'Matching ads in the chosen order (list only)',
            columns: AD_ROW_COLUMNS,
            summaryColumns: ['rank', 'advertiser', 'daysRunning', 'format', 'text', 'libraryUrl'],
            emptyByDesign: true,
        },
        {
            name: 'matches',
            description: 'Whether each ad passed the filters',
            columns: [
                { name: 'id', description: 'Ad Library id' },
                { name: 'matched', description: 'Passed the filters' },
            ],
            adKey: 'id',
            adColumns: ['matched'],
            internal: true,
        },
    ],
    aggregates: ['byGroup'],
    metrics: [
        { name: 'adsAnalyzed', description: 'Ads analyzed', format: 'count' },
        { name: 'matchedAds', description: 'Matching ads', format: 'count' },
        { name: 'matchedShare', description: 'Share 0-1 matching', format: 'percent' },
        { name: 'matchedAdvertisers', description: 'Advertisers with a matching ad', format: 'count' },
        { name: 'medianDays', description: 'Median running days, matching ads', format: 'decimal' },
        { name: 'groupCount', description: 'Groups, zero for a list', format: 'count' },
    ],
    headline: [
        { metric: 'matchedAds', label: 'Matching ads' },
        { metric: 'matchedShare', label: 'Share of all ads' },
        { metric: 'matchedAdvertisers', label: 'Advertisers' },
        { metric: 'medianDays', label: 'Median days running' },
    ],
    resultSchema: ResultSchema as unknown as z.ZodType<ModuleResult>,
    run: runExplore,
});
