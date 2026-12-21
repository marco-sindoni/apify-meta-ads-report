import { describe, expect, it } from 'vitest';
import { acquire, toAcquisitionRequest } from '../../src/acquire/index.js';
import { validateAndNormalize } from '../../src/data/index.js';
import { parseInput } from '../../src/input.js';
import { COLLECTED_AT, curiousRows, officialRows } from '../data/helpers.js';
import { createFakeGateway } from './fake-gateway.js';

describe('input → acquire → validateAndNormalize', () => {
    it('accepts the ads of a page search, with the private page reported', async () => {
        const urls = ['https://www.facebook.com/Gymshark', 'https://www.facebook.com/allbirds'];
        const request = toAcquisitionRequest(parseInput({ advertisers: urls, maxAdsPerAdvertiser: 30 }));
        const result = await acquire(request, createFakeGateway({ scraperRows: curiousRows().slice(0, 61) }));
        if (result.status !== 'acquired') throw new Error(result.message);
        const validation = validateAndNormalize(result.rows, { language: 'en', collectedAt: COLLECTED_AT });
        if (validation.status !== 'accepted') throw new Error(validation.message);
        expect(validation.ads).toHaveLength(30);
        expect(validation.quality.notFoundSources).toEqual(['https://www.facebook.com/allbirds']);
    });

    it('accepts a dataset of the official scraper', async () => {
        const gateway = createFakeGateway({ datasets: { official: officialRows() } });
        const result = await acquire(toAcquisitionRequest(parseInput({ datasetId: 'official' })), gateway);
        if (result.status !== 'acquired') throw new Error(result.message);
        const validation = validateAndNormalize(result.rows, { language: 'en', collectedAt: COLLECTED_AT });
        expect(validation.status === 'accepted' && validation.quality.sourceFormat).toBe('apify');
    });
});
