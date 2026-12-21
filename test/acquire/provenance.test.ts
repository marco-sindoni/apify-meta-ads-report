import { describe, expect, it } from 'vitest';
import { datasetProvenance, searchProvenance } from '../../src/acquire/provenance.js';
import { toAcquisitionRequest } from '../../src/acquire/request.js';
import type { SearchRequest } from '../../src/acquire/types.js';
import { parseInput } from '../../src/input.js';

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const run = { runId: 'r', status: 'SUCCEEDED', datasetId: 'd' };
const request = (input: object) => toAcquisitionRequest(parseInput(input)) as SearchRequest;

describe('provenance', () => {
    it('records the pages of an advertiser search', () => {
        const urls = ['https://www.facebook.com/Gymshark'];
        expect(searchProvenance(request({ advertisers: urls }), run, 7)).toEqual({
            mode: 'search',
            advertisers: urls,
            activeStatus: 'active',
            maxAds: 50,
            scraperRunId: 'r',
            datasetId: 'd',
            rowsReceived: 7,
            acquiredAt: expect.stringMatching(ISO),
        });
    });

    it('records keyword and country of a keyword search', () => {
        const provenance = searchProvenance(request({ keyword: 'materasso', country: 'it' }), run, 7);
        expect(provenance).toMatchObject({ keyword: 'materasso', country: 'IT', maxAds: 100 });
        expect(provenance).not.toHaveProperty('advertisers');
    });

    it('records only the dataset in dataset mode', () => {
        expect(datasetProvenance({ id: 'd', maxAds: 10 }, [{}, null, 'row'])).toEqual({
            mode: 'dataset',
            maxAds: 10,
            datasetId: 'd',
            rowsReceived: 3,
            acquiredAt: expect.stringMatching(ISO),
        });
    });
});
