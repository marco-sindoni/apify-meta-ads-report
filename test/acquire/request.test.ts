import { describe, expect, it } from 'vitest';
import { sourceCount, toAcquisitionRequest } from '../../src/acquire/request.js';
import { parseInput } from '../../src/input.js';

const PAGES = ['https://www.facebook.com/Gymshark', 'https://www.facebook.com/Nike'];

describe('toAcquisitionRequest', () => {
    it('uses the dataset first and flags the ignored search', () => {
        expect(toAcquisitionRequest(parseInput({ datasetId: 'abc' }))).toEqual({
            mode: 'dataset',
            datasetId: 'abc',
            maxAds: 1000,
            ignoredSearch: false,
        });
        expect(toAcquisitionRequest(parseInput({ datasetId: 'abc', keyword: 'x', advertisers: PAGES }))).toMatchObject({
            mode: 'dataset',
            ignoredSearch: true,
        });
    });

    it('uses the pages before the keyword, with the limit per page', () => {
        const request = toAcquisitionRequest(parseInput({ advertisers: PAGES, keyword: 'x', maxAdsPerAdvertiser: 20 }));
        expect(request).toEqual({
            mode: 'search',
            sources: { kind: 'advertisers', urls: PAGES },
            perSource: 20,
            maxAds: 40,
            activeStatus: 'active',
        });
        if (request.mode === 'search') expect(sourceCount(request)).toBe(2);
    });

    it('uses the keyword with its own limit', () => {
        expect(toAcquisitionRequest(parseInput({ keyword: 'running shoes', maxAds: 60, activeStatus: 'all' }))).toEqual(
            {
                mode: 'search',
                sources: { kind: 'keyword', keyword: 'running shoes', country: 'ALL' },
                perSource: 60,
                maxAds: 60,
                activeStatus: 'all',
            },
        );
    });
});
