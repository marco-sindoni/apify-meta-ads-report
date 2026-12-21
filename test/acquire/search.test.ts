import { describe, expect, it } from 'vitest';
import { acquire } from '../../src/acquire/index.js';
import type { AcquisitionResult, SearchRequest } from '../../src/acquire/types.js';
import { newYorkRows } from '../data/helpers.js';
import { createFakeGateway } from './fake-gateway.js';

const search = (overrides: Partial<SearchRequest> = {}): SearchRequest => ({
    mode: 'search',
    searchTerms: ['restaurant', 'steakhouse'],
    location: 'New York, USA',
    maxPlaces: 100,
    ...overrides,
});

function failed(result: AcquisitionResult) {
    if (result.status !== 'failed') throw new Error(`expected a failure, got ${result.status}`);
    return result;
}

describe('acquire – search mode', () => {
    it('starts the scraper once, in English, and returns the rows unchanged', async () => {
        const rows = newYorkRows();
        const gateway = createFakeGateway({ scraperRows: rows });
        const result = await acquire(search(), gateway);

        expect(gateway.calls.runScraper).toHaveLength(1);
        expect(gateway.calls.runScraper[0]?.input).toMatchObject({ language: 'en', maxCrawledPlacesPerSearch: 50 });
        expect(result.status).toBe('acquired');
        if (result.status === 'acquired') expect(result.rows).toEqual(rows);
    });

    it('truncates the rows to maxPlaces when the scraper returns more', async () => {
        const gateway = createFakeGateway({ scraperRows: newYorkRows() });
        const result = await acquire(
            search({ searchTerms: ['restaurant', 'steakhouse', 'pizza'], maxPlaces: 20 }),
            gateway,
        );

        expect(gateway.calls.listItems).toEqual([{ datasetId: 'scraper-dataset', limit: 20 }]);
        expect(result.status === 'acquired' && result.rows.length).toBe(20);
    });

    it('reports a search without results', async () => {
        const result = failed(await acquire(search(), createFakeGateway({ scraperRows: [] })));
        expect(result.reason).toBe('no-results');
        expect(result.message).toMatch(/search terms and location/i);
        expect(result.details).toMatchObject({ searchTerms: ['restaurant', 'steakhouse'], location: 'New York, USA' });
    });

    it.each(['FAILED', 'TIMED-OUT', 'ABORTED'])(
        'fails with the run ID and status when the scraper ends %s',
        async (status) => {
            const result = failed(
                await acquire(search(), createFakeGateway({ scraperRows: [], scraperStatus: status })),
            );
            expect(result.reason).toBe('scraper-failed');
            expect(result.details).toEqual({ runId: 'scraper-run', status });
            expect(result.message).toContain(status);
            expect(result.message).toContain('scraper-run');
        },
    );

    it('fails when the platform refuses to start the scraper', async () => {
        const gateway = createFakeGateway({ scraperStartError: new Error('Not enough credit') });
        const result = failed(await acquire(search(), gateway));
        expect(result.reason).toBe('scraper-start-failed');
        expect(result.message).toContain('Not enough credit');
    });

    it.each([
        [undefined, 900],
        [3600, 900],
        [600, 480],
        [180, 60],
    ])('with %s seconds left gives the scraper %i seconds', async (secondsLeft, timeoutSecs) => {
        const gateway = createFakeGateway({ scraperRows: newYorkRows(), secondsLeft });
        await acquire(search(), gateway);
        expect(gateway.calls.runScraper[0]?.timeoutSecs).toBe(timeoutSecs);
    });

    it('does not start the scraper when too little time is left', async () => {
        const gateway = createFakeGateway({ scraperRows: newYorkRows(), secondsLeft: 179 });
        const result = failed(await acquire(search(), gateway));
        expect(result.reason).toBe('insufficient-time');
        expect(result.details).toEqual({ availableSecs: 59, minScraperSecs: 60 });
        expect(gateway.calls.runScraper).toHaveLength(0);
    });
});
