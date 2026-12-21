import { describe, expect, it } from 'vitest';
import { validateAndNormalize } from '../../src/data/index.js';
import { domainOf, httpUrl, normalizeRows, toAd } from '../../src/data/normalize.js';
import { AdSchema } from '../../src/data/types.js';
import { COLLECTED_AT, curiousRows, mapsRows, officialRows, type Row } from './helpers.js';

const options = { language: 'en', collectedAt: COLLECTED_AT } as const;
const DAY = 86_400;
const collected = Date.parse(COLLECTED_AT) / 1000;

/** A minimal valid row of curious_coder. */
const raw = (overrides: Row = {}, snapshot: Row = {}): Row => ({
    ad_archive_id: '1',
    page_id: '9',
    page_name: ' Acme ',
    start_date: collected - 40 * DAY,
    is_active: true,
    snapshot,
    ...overrides,
});
const ad = (overrides: Row = {}, snapshot: Row = {}) => toAd(raw(overrides, snapshot), 'curious_coder', COLLECTED_AT);

describe('normalization of the real fixtures', () => {
    it.each([
        ['curious_coder', curiousRows, 120],
        ['apify', officialRows, 20],
    ] as const)('%s: every ad matches the schema', (format, rows, count) => {
        const result = validateAndNormalize(rows(), options);
        if (result.status !== 'accepted') throw new Error(result.message);
        expect(result.quality.sourceFormat).toBe(format);
        expect(result.ads).toHaveLength(count);
        for (const a of result.ads) {
            expect(AdSchema.safeParse(a).success).toBe(true);
            expect(a.text ?? '').not.toContain('{{');
            expect(a.libraryUrl).toMatch(/^https:\/\/www\.facebook\.com\/ads\/library\//);
        }
    });

    it('reports the private page and the availability of the modules', () => {
        const curious = validateAndNormalize(curiousRows(), options);
        if (curious.status !== 'accepted') throw new Error('rejected');
        expect(curious.quality.notFoundSources).toEqual(['https://www.facebook.com/allbirds']);
        expect(curious.quality.excluded.errors).toBe(1);
        expect(curious.quality.modules.audience.available).toBe(true);

        const official = validateAndNormalize(officialRows(), options);
        if (official.status !== 'accepted') throw new Error('rejected');
        expect(official.quality.modules.audience).toMatchObject({ available: false });
        expect(official.quality.modules.audience.reason).toContain('EU');
    });
});

describe('fields of an ad', () => {
    it('counts running days up to the collection for active ads and to the end for the others', () => {
        expect(ad().daysRunning).toBe(40);
        // Meta gives an estimated end to active ads too: ignored.
        expect(ad({ end_date: collected - 10 * DAY }).daysRunning).toBe(40);
        expect(ad({ is_active: false, end_date: collected - 10 * DAY }).daysRunning).toBe(30);
        expect(ad({ start_date: collected }).daysRunning).toBe(1);
    });

    it('takes the text of the first real card when the body is a catalog template', () => {
        const a = ad({}, { body: { text: '{{product.brand}}' }, cards: [{ body: '{{x}}' }, { body: 'Real copy' }] });
        expect(a.text).toBe('Real copy');
        expect(ad({}, { body: { text: '{{product.brand}}' } }).text).toBeNull();
    });

    it('maps formats and platforms, dropping unknown ones', () => {
        const formats = ['IMAGE', 'VIDEO', 'CAROUSEL', 'MULTI_IMAGES', 'DCO', 'DPA', 'EVENT', undefined];
        expect(formats.map((f) => ad({}, { display_format: f }).format)).toEqual([
            'image',
            'video',
            'carousel',
            'carousel',
            'dynamic',
            'dynamic',
            'other',
            'other',
        ]);
        expect(ad({ publisher_platform: ['FACEBOOK', 'INSTAGRAM', 'OCULUS', 5] }).platforms).toEqual([
            'facebook',
            'instagram',
        ]);
    });

    it('keeps only http links', () => {
        expect(ad({}, { link_url: 'javascript:alert(1)' }).landingUrl).toBeNull();
        expect(ad({ ad_library_url: 'data:text/html,x' }).libraryUrl).toBe(
            'https://www.facebook.com/ads/library/?id=1',
        );
        expect(httpUrl('ftp://a.b')).toBeNull();
        expect(domainOf('https://WWW.Shop.Example/x')).toBe('shop.example');
    });

    it('reads the domain shown on the ad when the link is a tracker', () => {
        const link_url = 'https://ad.doubleclick.net/ddm/clk/1';
        expect(ad({}, { link_url, caption: 'www.argos.co.uk/beds' }).landingDomain).toBe('argos.co.uk');
        expect(ad({}, { link_url, caption: 'Sleep better' }).landingDomain).toBe('ad.doubleclick.net');
        expect(ad({}, { link_url: 'https://acme.example/x', caption: 'other.example' }).landingDomain).toBe(
            'acme.example',
        );
    });

    it('sums EU and UK reach by country, age and gender', () => {
        const breakdown = (country: string, male: number, female: number) => ({
            country,
            age_gender_breakdowns: [{ age_range: '25-34', male, female, unknown: 1 }],
        });
        const a = ad({
            transparency_by_location: {
                eu_transparency: {
                    eu_total_reach: 100,
                    age_country_gender_reach_breakdown: [breakdown('IT', 10, 30), breakdown('DE', 50, 8)],
                },
                uk_transparency: { total_reach: 40, age_country_gender_reach_breakdown: [breakdown('GB', 20, 19)] },
            },
        });
        expect(a.euReach).toBe(140);
        expect(a.reachCountries).toEqual([
            { country: 'DE', reach: 59 },
            { country: 'IT', reach: 41 },
            { country: 'GB', reach: 40 },
        ]);
        expect(a.ageGenderReach).toEqual([{ age: '25-34', male: 80, female: 57, unknown: 3 }]);
        expect(ad().euReach).toBeNull();
    });
});

describe('exclusions', () => {
    it('leaves out political ads, duplicates, error rows and invalid rows, and counts them', () => {
        const rows = [
            raw(),
            raw(),
            raw({ ad_archive_id: '2', categories: ['POLITICAL_AND_ISSUE_ADS'] }),
            raw({ ad_archive_id: '3', spend: '100-200' }),
            raw({ ad_archive_id: '4' }),
            { error: 'Page is private', url: 'https://www.facebook.com/x' },
            { foo: 1 },
            raw({ ad_archive_id: '5' }),
        ];
        const result = normalizeRows(rows, { collectedAt: COLLECTED_AT, maxAds: 2 });
        expect(result.ads.map((a) => a.id)).toEqual(['1', '4']);
        expect(result).toMatchObject({
            excluded: { political: 2, duplicates: 1, errors: 1 },
            rowsInvalid: 1,
            truncatedByLimit: 1,
            notFoundSources: ['https://www.facebook.com/x'],
        });
    });
});

describe('rejection without a report', () => {
    const reason = (rows: unknown[]) => {
        const result = validateAndNormalize(rows, options);
        if (result.status !== 'rejected') throw new Error('accepted');
        return result;
    };

    it('rejects other datasets, empty ones and only private pages, with a clear message', () => {
        expect(reason([]).reason).toBe('empty');
        const maps = reason(mapsRows());
        expect(maps.reason).toBe('not-meta-ads');
        expect(maps.message).toContain('curious_coder/facebook-ads-library-scraper');
        expect(reason([{ error: 'Page is private', url: 'x' }]).message).toContain('error rows');
        expect(reason([null, 5, 'x']).reason).toBe('not-meta-ads');
    });

    it('rejects a mixed dataset and too few ads', () => {
        expect(reason([...mapsRows(10), ...curiousRows().slice(0, 10)]).reason).toBe('too-few-valid-rows');
        expect(reason(curiousRows().slice(0, 2)).reason).toBe('too-few-ads');
    });
});
