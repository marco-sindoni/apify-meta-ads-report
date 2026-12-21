import { describe, expect, it } from 'vitest';
import { acquire } from '../../src/acquire/index.js';
import type { DatasetRequest } from '../../src/acquire/types.js';
import { milanoRows } from '../data/helpers.js';
import { createFakeGateway } from './fake-gateway.js';

const fromDataset = (overrides: Partial<DatasetRequest> = {}): DatasetRequest => ({
    mode: 'dataset',
    datasetId: 'milano',
    maxPlaces: 100,
    ignoredSearch: false,
    ...overrides,
});

const bigDataset = (n: number) => Array.from({ length: n }, (_, i) => ({ placeId: `p${i}` }));

describe('acquire – dataset mode', () => {
    it('reads the whole Milano fixture without starting the scraper', async () => {
        const rows = milanoRows();
        const gateway = createFakeGateway({ datasets: { milano: rows } });
        const result = await acquire(fromDataset(), gateway);

        expect(gateway.calls.runScraper).toHaveLength(0);
        expect(result.status).toBe('acquired');
        if (result.status === 'acquired') expect(result.rows).toEqual(rows);
    });

    it('fails when the dataset does not exist or is not accessible', async () => {
        const result = await acquire(fromDataset({ datasetId: 'missing' }), createFakeGateway());
        expect(result).toMatchObject({
            status: 'failed',
            reason: 'dataset-not-found',
            details: { datasetId: 'missing' },
        });
        if (result.status === 'failed') expect(result.message).toContain('"missing"');
    });

    it('fails when the dataset is empty', async () => {
        const gateway = createFakeGateway({ datasets: { empty: [] } });
        const result = await acquire(fromDataset({ datasetId: 'empty' }), gateway);
        expect(result).toMatchObject({ status: 'failed', reason: 'dataset-empty', details: { datasetId: 'empty' } });
        expect(gateway.calls.listItems).toHaveLength(0);
    });

    it.each([
        [100, 200],
        [10, 20],
        [1000, 2000],
    ])('with maxPlaces %i reads at most %i rows', async (maxPlaces, cap) => {
        const gateway = createFakeGateway({ datasets: { big: bigDataset(5000) } });
        const result = await acquire(fromDataset({ datasetId: 'big', maxPlaces }), gateway);
        expect(gateway.calls.listItems).toEqual([{ datasetId: 'big', limit: cap }]);
        expect(result.status === 'acquired' && result.rows.length).toBe(cap);
    });

    it('uses the dataset and never the scraper when a search was given too', async () => {
        const gateway = createFakeGateway({ datasets: { milano: milanoRows() } });
        const result = await acquire(fromDataset({ ignoredSearch: true }), gateway);
        expect(result.status).toBe('acquired');
        expect(gateway.calls.runScraper).toHaveLength(0);
    });
});
