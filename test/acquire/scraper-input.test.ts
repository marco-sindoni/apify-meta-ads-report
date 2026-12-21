import { describe, expect, it } from 'vitest';
import { buildScraperInput, keywordSearchUrl } from '../../src/acquire/scraper-input.js';

describe('buildScraperInput', () => {
    it('passes the pages with the limits, reach details and sorting', () => {
        const urls = ['https://www.facebook.com/Gymshark', 'https://www.facebook.com/Nike'];
        expect(
            buildScraperInput({
                mode: 'search',
                sources: { kind: 'advertisers', urls },
                perSource: 20,
                maxAds: 40,
                activeStatus: 'all',
            }),
        ).toEqual({
            urls: urls.map((url) => ({ url })),
            limitPerSource: 20,
            count: 100, // 2 pages × (20 + 30 over the limit)
            scrapeAdDetails: true,
            'scrapePageAds.activeStatus': 'all',
            'scrapePageAds.countryCode': 'ALL',
            'scrapePageAds.sortBy': 'impressions_desc',
        });
    });

    it('turns a keyword into one Ad Library URL', () => {
        const input = buildScraperInput({
            mode: 'search',
            sources: { kind: 'keyword', keyword: 'materasso', country: 'IT' },
            perSource: 60,
            maxAds: 60,
            activeStatus: 'active',
        });
        expect(input.urls).toHaveLength(1);
        expect(input['scrapePageAds.countryCode']).toBe('IT');
    });

    it('escapes the keyword: it cannot add or change URL parameters', () => {
        const url = new URL(keywordSearchUrl('a&country=US#x "y"', 'IT', 'active'));
        expect(url.hostname).toBe('www.facebook.com');
        expect(url.hash).toBe('');
        expect(url.searchParams.getAll('country')).toEqual(['IT']);
        expect(url.searchParams.get('q')).toBe('a&country=US#x "y"');
        expect(url.searchParams.get('active_status')).toBe('active');
    });
});
