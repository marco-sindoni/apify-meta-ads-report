import { z } from 'zod';
import type { Ad } from '../../data/types.js';
import {
    AdvertisersParamSchema,
    AggregateRowSchema,
    NoteSchema,
    TopKParamSchema,
    UntrustedSchema,
    advertiserOrder,
    byAdvertisers,
    share,
    untrusted,
} from '../shared.js';
import { defineModule, type ModuleContext, type ModuleResult, type Note } from '../types.js';

/** People reached in the EU and UK by country, age and gender (spec 001 FR-016). */

export const AudienceParamsSchema = z.strictObject({ advertisers: AdvertisersParamSchema, topK: TopKParamSchema });
export type AudienceParams = z.infer<typeof AudienceParamsSchema>;

const CountrySchema = z.strictObject({
    country: z.string(),
    reach: z.number(),
    share: z.number(),
    ads: z.number().int(),
    advertisers: z.number().int(),
});
const AgeSchema = z.strictObject({
    age: z.string(),
    female: z.number(),
    male: z.number(),
    unknown: z.number(),
    total: z.number(),
    share: z.number(),
});
const ByAdvertiserSchema = z.strictObject({
    rank: z.number().int(),
    advertiser: z.string(),
    adsWithReach: z.number().int(),
    reach: z.number(),
    topCountry: z.string().nullable(),
    topAge: z.string().nullable(),
    femaleShare: z.number().nullable(),
    maleShare: z.number().nullable(),
});

export const AUDIENCE_METRICS = [
    'adsWithReach',
    'totalReach',
    'averageReach',
    'countryCount',
    'femaleShare',
    'maleShare',
    'topCountryShare',
    'topAgeShare',
] as const;

const ResultSchema = z.strictObject({
    tables: z.strictObject({
        byAdvertiser: z.array(ByAdvertiserSchema),
        countries: z.array(CountrySchema),
        ages: z.array(AgeSchema),
    }),
    selection: z.array(ByAdvertiserSchema.extend({ advertiser: UntrustedSchema })),
    aggregates: z.strictObject({ genders: z.array(AggregateRowSchema) }),
    metrics: z.strictObject(Object.fromEntries(AUDIENCE_METRICS.map((m) => [m, z.number()]))),
    notes: z.array(NoteSchema),
});

/** Youngest band first: "18-24" before "65+". */
const ageOrder = (a: string, b: string) => (parseInt(a, 10) || 999) - (parseInt(b, 10) || 999) || a.localeCompare(b);

function sumCountries(ads: readonly Ad[]) {
    const by = new Map<string, { reach: number; ads: number; advertisers: Set<string> }>();
    for (const a of ads) {
        for (const { country, reach } of a.reachCountries) {
            const c = by.get(country) ?? { reach: 0, ads: 0, advertisers: new Set<string>() };
            c.reach += reach;
            c.ads += 1;
            c.advertisers.add(a.advertiserId);
            by.set(country, c);
        }
    }
    const total = [...by.values()].reduce((s, c) => s + c.reach, 0);
    return [...by]
        .map(([country, c]) => ({
            country,
            reach: c.reach,
            share: share(c.reach, total),
            ads: c.ads,
            advertisers: c.advertisers.size,
        }))
        .sort((a, b) => b.reach - a.reach || a.country.localeCompare(b.country));
}

function sumAges(ads: readonly Ad[]) {
    const by = new Map<string, { female: number; male: number; unknown: number }>();
    for (const a of ads) {
        for (const r of a.ageGenderReach) {
            const g = by.get(r.age) ?? { female: 0, male: 0, unknown: 0 };
            g.female += r.female;
            g.male += r.male;
            g.unknown += r.unknown;
            by.set(r.age, g);
        }
    }
    const rows = [...by].map(([age, g]) => ({ age, ...g, total: g.female + g.male + g.unknown }));
    const total = rows.reduce((s, r) => s + r.total, 0);
    return rows.map((r) => ({ ...r, share: share(r.total, total) })).sort((a, b) => ageOrder(a.age, b.age));
}

function genders(ages: ReturnType<typeof sumAges>) {
    const female = ages.reduce((s, r) => s + r.female, 0);
    const male = ages.reduce((s, r) => s + r.male, 0);
    const unknown = ages.reduce((s, r) => s + r.unknown, 0);
    return { female, male, unknown, total: female + male + unknown };
}

const top = <T extends { share: number }>(rows: readonly T[]) =>
    rows.reduce<T | null>((best, r) => (best === null || r.share > best.share ? r : best), null);

export function runAudience(all: readonly Ad[], params: AudienceParams, _ctx: ModuleContext): ModuleResult {
    const scoped = byAdvertisers(all, params.advertisers);
    const ads = scoped.filter((a) => a.euReach !== null);
    const notes: Note[] = [];
    if (params.advertisers.length > 0 && scoped.length === 0) {
        notes.push({ code: 'no-matching-advertiser', message: 'No ad belongs to the requested advertisers.' });
    } else if (ads.length === 0) {
        notes.push({ code: 'no-reach-data', message: 'None of these ads has EU or UK reach data.' });
    }
    if (ads.length > 0) {
        notes.push({
            code: 'reach-eu-uk-only',
            message:
                'Meta publishes reach only for ads shown in the EU or the UK. The same person can be counted once per ad, so sums across ads are not unique people.',
        });
        const without = scoped.length - ads.length;
        if (without > 0) {
            notes.push({
                code: 'ads-without-reach',
                message: `${without} ads have no reach data and are left out.`,
                values: { count: without },
            });
        }
    }

    const countries = sumCountries(ads);
    const ages = sumAges(ads);
    const g = genders(ages);
    const totalReach = ads.reduce((s, a) => s + (a.euReach ?? 0), 0);
    const byAdvertiser = advertiserOrder(ads)
        .map((group) => {
            const groupAges = sumAges(group.ads);
            const groupGenders = genders(groupAges);
            const known = groupGenders.total > 0;
            return {
                advertiser: group.name,
                adsWithReach: group.ads.length,
                reach: group.ads.reduce((s, a) => s + (a.euReach ?? 0), 0),
                topCountry: sumCountries(group.ads)[0]?.country ?? null,
                topAge: top(groupAges)?.age ?? null,
                femaleShare: known ? share(groupGenders.female, groupGenders.total) : null,
                maleShare: known ? share(groupGenders.male, groupGenders.total) : null,
            };
        })
        .sort((a, b) => b.reach - a.reach || a.advertiser.localeCompare(b.advertiser))
        .map((r, i) => ({ rank: i + 1, ...r }));

    return {
        tables: { byAdvertiser, countries, ages },
        selection: byAdvertiser.slice(0, params.topK).map((r) => ({ ...r, advertiser: untrusted(r.advertiser) })),
        aggregates: {
            genders: (['female', 'male', 'unknown'] as const).map((key) => ({
                key,
                label: key,
                count: Math.round(g[key]),
            })),
        },
        metrics: {
            adsWithReach: ads.length,
            totalReach,
            averageReach: ads.length === 0 ? 0 : Math.round(totalReach / ads.length),
            countryCount: countries.length,
            femaleShare: share(g.female, g.total),
            maleShare: share(g.male, g.total),
            topCountryShare: countries[0]?.share ?? 0,
            topAgeShare: top(ages)?.share ?? 0,
        },
        notes,
    };
}

export const audienceModule = defineModule<AudienceParams>({
    id: 'audience',
    title: 'Audience in the EU and UK',
    description:
        'People reached in the EU and UK (Meta transparency data): per advertiser, country, age band and gender. ' +
        'No data for ads shown elsewhere.',
    questions: ['Who do competitors target?', 'Which countries do they reach?', 'What age and gender see the ads?'],
    requires: ['euReach', 'ageGender'],
    paramsSchema: AudienceParamsSchema,
    tables: [
        {
            name: 'byAdvertiser',
            description: 'Reach per advertiser, highest first',
            columns: [
                { name: 'rank', description: 'Position, 1 = highest reach', format: 'count' },
                { name: 'advertiser', description: 'Page name' },
                { name: 'adsWithReach', description: 'Ads with reach data', format: 'count' },
                { name: 'reach', description: 'EU/UK reach summed over ads', format: 'count' },
                { name: 'topCountry', description: 'Country reached most' },
                { name: 'topAge', description: 'Age band reached most' },
                { name: 'femaleShare', description: 'Share 0-1 of women', format: 'percent' },
                { name: 'maleShare', description: 'Share 0-1 of men', format: 'percent' },
            ],
            summaryColumns: ['rank', 'advertiser', 'reach', 'topCountry', 'topAge'],
        },
        {
            name: 'countries',
            chart: { label: 'country', values: ['reach'] },
            description: 'Reach per country, highest first',
            columns: [
                { name: 'country', description: 'Country' },
                { name: 'reach', description: 'Reach', format: 'count' },
                { name: 'share', description: 'Share 0-1 of reach', format: 'percent' },
                { name: 'ads', description: 'Ads', format: 'count' },
                { name: 'advertisers', description: 'Advertisers', format: 'count' },
            ],
            emptyByDesign: true,
        },
        {
            name: 'ages',
            chart: { label: 'age', values: ['female', 'male'] },
            description: 'Reach per age band and gender, youngest first',
            columns: [
                { name: 'age', description: 'Age band' },
                { name: 'female', description: 'Women reached', format: 'count' },
                { name: 'male', description: 'Men reached', format: 'count' },
                { name: 'unknown', description: 'Gender unknown', format: 'count' },
                { name: 'total', description: 'People reached', format: 'count' },
                { name: 'share', description: 'Share 0-1 of reach', format: 'percent' },
            ],
            emptyByDesign: true,
        },
    ],
    aggregates: ['genders'],
    metrics: [
        { name: 'adsWithReach', description: 'Ads with EU/UK reach data', format: 'count' },
        { name: 'totalReach', description: 'Reach summed over ads', format: 'count' },
        { name: 'averageReach', description: 'Average reach per ad', format: 'count' },
        { name: 'countryCount', description: 'Countries reached', format: 'count' },
        { name: 'femaleShare', description: 'Share 0-1 of women', format: 'percent' },
        { name: 'maleShare', description: 'Share 0-1 of men', format: 'percent' },
        { name: 'topCountryShare', description: 'Share 0-1 of the first country', format: 'percent' },
        { name: 'topAgeShare', description: 'Share 0-1 of the first age band', format: 'percent' },
    ],
    headline: [
        { metric: 'totalReach', label: 'Reach, summed over ads' },
        { metric: 'countryCount', label: 'Countries' },
        { metric: 'femaleShare', label: 'Women' },
        { metric: 'topAgeShare', label: 'Largest age band' },
    ],
    resultSchema: ResultSchema as unknown as z.ZodType<ModuleResult>,
    run: runAudience,
});
