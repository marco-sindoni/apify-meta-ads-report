import { describe, expect, it } from 'vitest';
import { curious, makeAd, runModule } from './helpers.js';

type Row = Record<string, unknown>;
const rows = (tables: unknown, name: string) => (tables as Record<string, Row[]>)[name]!;
const codes = (notes: readonly { code: string }[]) => notes.map((n) => n.code);

/** Two advertisers: Acme with three ads (one stopped), Bolt with one. Collected on 2026-12-21. */
const ads = [
    makeAd({
        id: 'a1',
        text: 'Shoes 20% off',
        startDate: '2026-12-01',
        daysRunning: 20,
        format: 'video',
        offers: ['percentDiscount'],
    }),
    makeAd({ id: 'a2', startDate: '2026-08-01', daysRunning: 142, angles: ['price'], euReach: 100, versions: 3 }),
    makeAd({ id: 'a3', startDate: '2025-10-01', daysRunning: 10, active: false, cta: 'Learn more' }),
    makeAd({ id: 'b1', advertiserName: 'Bolt', startDate: '2026-11-02', daysRunning: 49, text: null, title: null }),
];

describe('advertisers', () => {
    it('compares pages with figures computed from their ads', () => {
        const { tables, metrics, notes } = runModule('advertisers', ads);
        expect(rows(tables, 'table')[0]).toMatchObject({
            rank: 1,
            advertiser: 'Acme',
            ads: 3,
            activeAds: 2,
            newLast30: 1,
            medianDays: 20,
            maxDays: 142,
            versions: 5,
            videoShare: 0.333,
            offerShare: 0.333,
            topCta: 'Shop now',
            euReach: 100,
        });
        expect(rows(tables, 'table')[1]).toMatchObject({ advertiser: 'Bolt', ads: 1, euReach: null });
        expect(metrics).toMatchObject({ adsAnalyzed: 4, advertiserCount: 2, activeAds: 3, newAdsLast30: 1 });
        expect(notes[0]).toMatchObject({ code: 'single-ad-advertisers', values: { count: 1 } });
    });
});

describe('longevity', () => {
    it('ranks only running ads, longest first', () => {
        const { tables, metrics } = runModule('longevity', ads);
        expect(rows(tables, 'ads').map((r) => r.id)).toEqual(['a2', 'b1', 'a1']);
        expect(metrics).toMatchObject({ activeAds: 3, over30: 2, over90: 1, over90Share: 0.333, longestDays: 142 });
    });

    it('shows the repeats of a text once, and says how many it left out', () => {
        const repeated = [
            makeAd({ id: 'r1', daysRunning: 90, text: 'Same words' }),
            makeAd({ id: 'r2', daysRunning: 80, text: 'Same\u2800\u2800 WORDS' }),
            makeAd({ id: 'r3', daysRunning: 70, text: 'Same words', advertiserName: 'Bolt' }),
            makeAd({ id: 'r4', daysRunning: 60, text: null }),
            makeAd({ id: 'r5', daysRunning: 50, text: null }),
        ];
        const { tables, metrics, notes } = runModule('longevity', repeated);
        expect(rows(tables, 'ads').map((r) => [r.id, r.rank, r.versions])).toEqual([
            ['r1', 1, 2],
            ['r3', 2, 1],
            ['r4', 3, 1],
            ['r5', 4, 1],
        ]);
        expect(metrics.activeAds).toBe(5);
        expect(notes).toContainEqual(expect.objectContaining({ code: 'repeated-texts', values: { count: 1 } }));
    });

    it('explains empty results', () => {
        expect(codes(runModule('longevity', ads, { minDays: 500 }).notes)).toEqual(['all-filtered-out']);
        expect(codes(runModule('longevity', ads, { advertisers: ['Nobody'] }).notes)).toEqual([
            'no-matching-advertiser',
        ]);
        expect(codes(runModule('longevity', [makeAd({ active: false })]).notes)).toEqual(['no-active-ads']);
    });
});

describe('calendar', () => {
    it('counts launches per month from the first used one, and the ads before the window', () => {
        const { tables, metrics, notes } = runModule('calendar', ads);
        const periods = rows(tables, 'periods');
        expect(periods[0]).toMatchObject({ period: '2026-08', started: 1 });
        expect(periods.at(-1)).toMatchObject({ period: '2026-12', started: 1, stillRunning: 1 });
        expect(periods).toHaveLength(5);
        expect(metrics).toMatchObject({ startedLast30: 1, startedLast90: 2, beforeWindow: 1 });
        expect(codes(notes)).toEqual(['older-ads-outside-calendar']);
    });

    it('groups by week from Monday', () => {
        const { tables } = runModule('calendar', [makeAd({ startDate: '2026-12-20' })], { period: 'week' });
        expect(rows(tables, 'periods')[0]).toMatchObject({ period: '2026-12-14', started: 1 });
    });

    it('marks peaks and warns when only running ads were collected', () => {
        const burst = [
            ...Array.from({ length: 6 }, () => makeAd({ startDate: '2026-11-10' })),
            makeAd({ startDate: '2026-09-10' }),
        ];
        const { tables, notes } = runModule('calendar', burst);
        expect(
            rows(tables, 'periods')
                .filter((p) => p.peak)
                .map((p) => p.period),
        ).toEqual(['2026-11']);
        expect(codes(notes)).toContain('only-active-ads');
    });
});

describe('messaging', () => {
    it('counts offers and angles on the ads with text', () => {
        const { tables, metrics, notes } = runModule('messaging', ads);
        expect(rows(tables, 'offers')).toEqual([{ offer: 'percentDiscount', ads: 1, share: 0.333, advertisers: 1 }]);
        expect(rows(tables, 'examples').map((r) => r.id)).toEqual(['a1']);
        expect(metrics).toMatchObject({ adsWithText: 3, adsWithOffer: 1, offerShare: 0.333, ctaCount: 2 });
        expect(codes(notes)).toEqual(['ads-without-text', 'keyword-detection']);
    });

    it('says when no ad has the asked offer', () => {
        expect(codes(runModule('messaging', ads, { offer: 'gift' }).notes)).toContain('offer-not-found');
    });
});

describe('audience', () => {
    const reached = [
        makeAd({
            euReach: 100,
            reachCountries: [
                { country: 'IT', reach: 80 },
                { country: 'DE', reach: 20 },
            ],
            ageGenderReach: [
                { age: '18-24', male: 10, female: 30, unknown: 0 },
                { age: '25-34', male: 40, female: 20, unknown: 0 },
            ],
        }),
        makeAd({ advertiserName: 'Bolt', euReach: 300, reachCountries: [{ country: 'DE', reach: 300 }] }),
        makeAd(),
    ];

    it('sums reach by country, age and gender and always tells what the figure means', () => {
        const { tables, metrics, notes } = runModule('audience', reached);
        expect(rows(tables, 'countries')[0]).toMatchObject({ country: 'DE', reach: 320, ads: 2, advertisers: 2 });
        expect(rows(tables, 'byAdvertiser').map((r) => [r.advertiser, r.reach, r.femaleShare])).toEqual([
            ['Bolt', 300, null],
            ['Acme', 100, 0.5],
        ]);
        expect(metrics).toMatchObject({ adsWithReach: 2, totalReach: 400, femaleShare: 0.5, topAgeShare: 0.6 });
        expect(codes(notes)).toEqual(['reach-eu-uk-only', 'ads-without-reach']);
    });
});

describe('explore', () => {
    it('combines filters', () => {
        const { tables, metrics } = runModule('explore', ads, { status: 'running', minDays: 30, order: 'asc' });
        expect(rows(tables, 'ads').map((r) => r.id)).toEqual(['b1', 'a2']);
        expect(metrics).toMatchObject({ adsAnalyzed: 4, matchedAds: 2, matchedShare: 0.5, groupCount: 0 });
        expect(rows(tables, 'matches').filter((r) => r.matched)).toHaveLength(2);
        const ids = (params: object) => rows(runModule('explore', ads, params).tables, 'ads').map((r) => r.id);
        expect(ids({ textContains: 'SHOES', offers: ['percentDiscount', 'gift'] })).toEqual(['a1']);
        expect(ids({ startedFrom: '2026-08-01', startedTo: '2026-11-30' })).toEqual(['a2', 'b1']);
        expect(ids({ formats: ['video'] })).toEqual(['a1']);
    });

    it('groups, also by fields with several values', () => {
        const { tables, notes } = runModule('explore', ads, { groupBy: 'platform' });
        expect(rows(tables, 'groups').map((g) => [g.label, g.ads])).toEqual([
            ['facebook', 4],
            ['instagram', 4],
        ]);
        expect(codes(notes)).toContain('multi-value-groups');
        const byOffer = runModule('explore', ads, { groupBy: 'offer' });
        expect(byOffer.notes.find((n) => n.code === 'ads-without-group')?.values).toEqual({ count: 3 });
    });

    it('warns when nothing matches and when the collection was cut', () => {
        expect(codes(runModule('explore', ads, { textContains: 'zzz' }).notes)).toEqual(['no-match']);
        const collection = { truncatedByLimit: 5, searchLimitReached: true } as const;
        expect(codes(runModule('explore', ads, {}, { collection }).notes)).toEqual(['collection-incomplete']);
    });

    it('refuses a reversed period', () => {
        expect(() => runModule('explore', ads, { startedFrom: '2026-12-01', startedTo: '2026-01-01' })).toThrow(
            /startedTo/,
        );
    });
});

describe('totals agree on the real fixture', () => {
    const { ads: real } = curious();

    it('tables add up to the ads analyzed', () => {
        const sum = (list: Row[], key: string) => list.reduce((s, r) => s + Number(r[key]), 0);
        expect(sum(rows(runModule('advertisers', real).tables, 'table'), 'ads')).toBe(real.length);
        const calendar = runModule('calendar', real);
        expect(sum(rows(calendar.tables, 'periods'), 'started') + calendar.metrics.beforeWindow!).toBe(real.length);
        const longevity = runModule('longevity', real);
        const repeats = Number(longevity.notes.find((n) => n.code === 'repeated-texts')?.values?.count);
        expect(rows(longevity.tables, 'ads').length + repeats).toBe(real.filter((a) => a.active).length);
        const explore = runModule('explore', real, { groupBy: 'format' });
        expect(sum(rows(explore.tables, 'groups'), 'ads')).toBe(real.length);
    });
});
