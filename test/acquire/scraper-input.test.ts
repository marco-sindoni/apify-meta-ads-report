import { describe, expect, it } from 'vitest';
import { buildScraperInput } from '../../src/acquire/scraper-input.js';
import type { SearchRequest } from '../../src/acquire/types.js';

const request = (searchTerms: string[], maxPlaces: number): SearchRequest => ({
    mode: 'search',
    searchTerms,
    location: 'New York, USA',
    maxPlaces,
});

describe('buildScraperInput', () => {
    it('sets every fixed value of the contract', () => {
        expect(buildScraperInput(request(['restaurant', 'steakhouse'], 100))).toEqual({
            searchStringsArray: ['restaurant', 'steakhouse'],
            locationQuery: 'New York, USA',
            language: 'en',
            maxCrawledPlacesPerSearch: 50,
            skipClosedPlaces: false,
            scrapePlaceDetailPage: false,
            maxReviews: 0,
            maxImages: 0,
            maxQuestions: 0,
            scrapeReviewsPersonalData: false,
            scrapeContacts: false,
            scrapeDirectories: false,
            includeWebResults: false,
            scrapeTableReservationProvider: false,
            scrapeOrderOnline: false,
            scrapeImageAuthors: false,
            enableCompetitorAnalysis: false,
            maximumLeadsEnrichmentRecords: 0,
        });
    });

    it.each([
        [100, 2, 50],
        [10, 3, 4],
        [10, 20, 1],
        [1000, 1, 1000],
    ])('splits a limit of %i over %i terms as %i per term', (maxPlaces, terms, perTerm) => {
        const searchTerms = Array.from({ length: terms }, (_, i) => `term ${i}`);
        expect(buildScraperInput(request(searchTerms, maxPlaces)).maxCrawledPlacesPerSearch).toBe(perTerm);
    });

    it('copies the terms array instead of sharing it', () => {
        const terms = ['gym'];
        const input = buildScraperInput(request(terms, 10));
        terms.push('pool');
        expect(input.searchStringsArray).toEqual(['gym']);
    });
});
