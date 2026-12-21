import { describe, expect, it } from 'vitest';
import { acquire } from '../../src/acquire/index.js';
import type { DatasetRequest } from '../../src/acquire/types.js';
import { curiousRows } from '../data/helpers.js';
import { createFakeGateway } from './fake-gateway.js';

const fromDataset = (overrides: Partial<DatasetRequest> = {}): DatasetRequest => ({
    mode: 'dataset',
    datasetId: 'curious',
    maxAds: 1000,
    ignoredSearch: false,
    ...overrides,
});

describe('acquire – dataset mode', () => {
    it('reads the whole dataset without starting the scraper, even when a search was given too', async () => {
        const rows = curiousRows();
        const gateway = createFakeGateway({ datasets: { curious: rows } });
        const result = await acquire(fromDataset({ ignoredSearch: true }), gateway);
        expect(gateway.calls.runScraper).toHaveLength(0);
        expect(result.status === 'acquired' && result.rows).toEqual(rows);
        if (result.status === 'acquired') {
            expect(result.provenance).toMatchObject({ mode: 'dataset', datasetId: 'curious', rowsReceived: 121 });
        }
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
        expect(result).toMatchObject({ status: 'failed', reason: 'dataset-empty' });
        expect(gateway.calls.listItems).toHaveLength(0);
    });

    it.each([
        [1000, 1200],
        [15, 18],
    ])('for %i ads reads at most %i rows', async (maxAds, cap) => {
        const big = Array.from({ length: 5000 }, (_, i) => ({ ad_archive_id: `${i}` }));
        const gateway = createFakeGateway({ datasets: { big } });
        const result = await acquire(fromDataset({ datasetId: 'big', maxAds }), gateway);
        expect(gateway.calls.listItems).toEqual([{ datasetId: 'big', limit: cap }]);
        expect(result.status === 'acquired' && result.rows.length).toBe(cap);
    });
});
