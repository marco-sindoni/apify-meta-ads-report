import { describe, expect, it } from 'vitest';
import { acquire } from '../../src/acquire/index.js';
import { datasetProvenance, searchProvenance } from '../../src/acquire/provenance.js';
import { newYorkRows } from '../data/helpers.js';
import { createFakeGateway } from './fake-gateway.js';

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

describe('provenance – search mode', () => {
    it('records every search field', async () => {
        const gateway = createFakeGateway({ scraperRows: newYorkRows() });
        const result = await acquire(
            { mode: 'search', searchTerms: ['restaurant', 'steakhouse'], location: 'New York, USA', maxPlaces: 50 },
            gateway,
        );
        if (result.status !== 'acquired') throw new Error(result.message);
        expect(result.provenance).toEqual({
            mode: 'search',
            searchTerms: ['restaurant', 'steakhouse'],
            location: 'New York, USA',
            language: 'en',
            maxPlaces: 50,
            scraperRunId: 'scraper-run',
            datasetId: 'scraper-dataset',
            rowsReceived: 50,
            acquiredAt: expect.stringMatching(ISO),
        });
    });

    it('builds the same fields without the gateway', () => {
        const provenance = searchProvenance(
            { mode: 'search', searchTerms: ['gym'], location: 'Bergamo', maxPlaces: 10 },
            { runId: 'r', status: 'SUCCEEDED', datasetId: 'd' },
            7,
        );
        expect(provenance).toMatchObject({ scraperRunId: 'r', datasetId: 'd', rowsReceived: 7, language: 'en' });
    });
});

describe('provenance – dataset mode', () => {
    it('derives search terms and language from the New York rows', async () => {
        const gateway = createFakeGateway({ datasets: { ny: newYorkRows() } });
        const result = await acquire(
            { mode: 'dataset', datasetId: 'ny', maxPlaces: 100, ignoredSearch: false },
            gateway,
        );
        if (result.status !== 'acquired') throw new Error(result.message);
        expect(result.provenance).toEqual({
            mode: 'dataset',
            searchTerms: ['restaurant', 'steakhouse'],
            language: 'en',
            maxPlaces: 100,
            datasetId: 'ny',
            rowsReceived: 100,
            acquiredAt: expect.stringMatching(ISO),
        });
        expect(result.provenance).not.toHaveProperty('location');
        expect(result.provenance).not.toHaveProperty('scraperRunId');
    });

    it('keeps the most frequent language', () => {
        const rows = [{ language: 'it' }, { language: 'en' }, { language: 'it' }, { language: 7 }];
        expect(datasetProvenance({ id: 'd', maxPlaces: 10 }, rows).language).toBe('it');
    });

    it('omits terms and language the rows do not have', () => {
        const provenance = datasetProvenance({ id: 'd', maxPlaces: 10 }, [{ title: 'x' }, null, 'row']);
        expect(provenance).not.toHaveProperty('searchTerms');
        expect(provenance).not.toHaveProperty('language');
        expect(provenance.rowsReceived).toBe(3);
    });
});
