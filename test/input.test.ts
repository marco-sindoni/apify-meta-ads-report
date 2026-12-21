import { describe, expect, it } from 'vitest';
import { isAdvertiserUrl, parseInput, parseInputOrError, requestedAds } from '../src/input.js';

const PAGE = 'https://www.facebook.com/Gymshark';
const message = (raw: unknown) => {
    const result = parseInputOrError(raw);
    if (result.ok) throw new Error('expected an input error');
    return result.message;
};

describe('sources', () => {
    it('applies the defaults', () => {
        expect(parseInput({ advertisers: [PAGE] })).toEqual({
            advertisers: [PAGE],
            country: 'ALL',
            maxAdsPerAdvertiser: 50,
            maxAds: 100,
            activeStatus: 'active',
            reportLanguage: 'en',
        });
    });

    it('names the three sources when none is given', () => {
        for (const raw of [undefined, {}, { question: 'Who advertises?' }, { advertisers: [], keyword: ' ' }]) {
            const text = message(raw);
            for (const field of ['"advertisers"', '"keyword"', '"datasetId"']) expect(text).toContain(field);
        }
    });

    it('accepts strings and { url } objects, trimmed, without duplicates', () => {
        const input = parseInput({
            advertisers: [PAGE, { url: ` ${PAGE}/ ` }, '', { url: 'https://facebook.com/Nike' }],
        });
        expect(input.advertisers).toHaveLength(2);
    });

    it('rejects more than 10 pages', () => {
        const advertisers = Array.from({ length: 11 }, (_, i) => `https://www.facebook.com/page${i}`);
        expect(message({ advertisers })).toContain('from 1 to 10');
    });

    it('counts the ads requested by each source', () => {
        const pages = [PAGE, 'https://www.facebook.com/Nike'];
        expect(requestedAds(parseInput({ advertisers: pages, maxAdsPerAdvertiser: 30 }))).toBe(60);
        expect(requestedAds(parseInput({ keyword: 'shoes', maxAds: 40 }))).toBe(40);
        expect(requestedAds(parseInput({ datasetId: 'd' }))).toBe(1000);
    });
});

describe('advertiser URLs: only https on facebook.com reaches the scraper', () => {
    it.each([PAGE, 'https://m.facebook.com/Nike', 'https://www.facebook.com/ads/library/?view_all_page_id=1'])(
        'accepts %s',
        (url) => expect(isAdvertiserUrl(url)).toBe(true),
    );

    it.each([
        'Gymshark',
        'http://www.facebook.com/Gymshark',
        'https://www.facebook.com/',
        'https://facebook.com.evil.example/Gymshark',
        'https://evilfacebook.com/Gymshark',
        'https://www.instagram.com/gymshark',
        'javascript:alert(1)',
    ])('rejects %s', (url) => {
        expect(isAdvertiserUrl(url)).toBe(false);
        expect(message({ advertisers: [url] })).toContain('Facebook page URL');
    });
});

describe('options', () => {
    it('normalizes the country code and rejects names', () => {
        expect(parseInput({ keyword: 'x', country: 'it' }).country).toBe('IT');
        expect(parseInput({ keyword: 'x', country: '' }).country).toBe('ALL');
        expect(message({ keyword: 'x', country: 'Italy' })).toContain('two-letter');
    });

    it.each([
        ['maxAds', 19],
        ['maxAds', 501],
        ['maxAds', 20.5],
        ['maxAdsPerAdvertiser', 9],
        ['maxAdsPerAdvertiser', 201],
        ['maxAdsPerAdvertiser', 'many'],
        ['activeStatus', 'running'],
        ['reportLanguage', 'fr'],
    ])('explains a bad %s = %s', (field, value) => {
        expect(message({ keyword: 'x', [field]: value })).toContain(`"${field}"`);
    });

    it('keeps question and keyword within their length', () => {
        expect(parseInput({ datasetId: 'x', question: 'a'.repeat(500) }).question).toHaveLength(500);
        expect(message({ datasetId: 'x', question: 'a'.repeat(501) })).toContain('at most 500 characters');
        expect(message({ keyword: 'a'.repeat(101) })).toContain('at most 100 characters');
        expect(parseInput({ datasetId: 'x', question: '   ' }).question).toBeUndefined();
    });

    it('never leaks raw validation output', () => {
        for (const raw of [{}, 'text', { advertisers: 'x' }, { advertisers: [5] }, { keyword: 5 }, { datasetId: 5 }]) {
            expect(message(raw)).not.toMatch(/invalid_type|too_big|too_small|"code"|"path"|expected/i);
        }
    });
});
