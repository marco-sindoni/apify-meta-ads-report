import { ACQUIRE } from './constants.js';
import type { AdSources, ScraperInput, SearchRequest } from './types.js';

/** Meta Ad Library search URL for a keyword (plan R2). */
export function keywordSearchUrl(keyword: string, country: string, activeStatus: 'active' | 'all'): string {
    const params = new URLSearchParams({
        active_status: activeStatus,
        ad_type: 'all',
        country,
        q: keyword,
        search_type: 'keyword_unordered',
        media_type: 'all',
    });
    return `https://www.facebook.com/ads/library/?${params.toString()}`;
}

export function sourceUrls(sources: AdSources, activeStatus: 'active' | 'all'): string[] {
    return sources.kind === 'advertisers'
        ? [...sources.urls]
        : [keywordSearchUrl(sources.keyword, sources.country, activeStatus)];
}

/**
 * Input of curious_coder/facebook-ads-library-scraper (plan R1). `scrapeAdDetails` brings Meta's EU/UK reach data
 * at no extra cost; page ads are sorted by impressions so the limit keeps the most seen ones.
 */
export function buildScraperInput(request: SearchRequest): ScraperInput {
    const urls = sourceUrls(request.sources, request.activeStatus);
    return {
        urls: urls.map((url) => ({ url })),
        limitPerSource: request.perSource,
        // `count` stops the whole run and also counts the ads over the limit of each page: with several pages, room is
        // left for them, or the last pages would get no ads (seen on a real run).
        count: urls.length > 1 ? urls.length * (request.perSource + ACQUIRE.scraperOvershootPerSource) : request.maxAds,
        scrapeAdDetails: true,
        'scrapePageAds.activeStatus': request.activeStatus,
        'scrapePageAds.countryCode': request.sources.kind === 'keyword' ? request.sources.country : 'ALL',
        'scrapePageAds.sortBy': 'impressions_desc',
    };
}
