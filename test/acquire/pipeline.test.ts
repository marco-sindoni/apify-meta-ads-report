import { describe, expect, it } from 'vitest';
import { acquire } from '../../src/acquire/index.js';
import { validateAndNormalize } from '../../src/data/index.js';
import { milanoRows, newYorkRows } from '../data/helpers.js';
import { createFakeGateway } from './fake-gateway.js';

describe('acquire → validateAndNormalize', () => {
    it('accepts the New York fixture coming from the scraper', async () => {
        const gateway = createFakeGateway({ scraperRows: newYorkRows() });
        const result = await acquire(
            { mode: 'search', searchTerms: ['restaurant', 'steakhouse'], location: 'New York, USA', maxPlaces: 100 },
            gateway,
        );
        if (result.status !== 'acquired') throw new Error(result.message);

        const validation = validateAndNormalize(result.rows, { maxPlaces: 100 });
        expect(validation.status).toBe('accepted');
        if (validation.status === 'accepted') expect(validation.places).toHaveLength(98);
    });

    it('accepts the Milano fixture read as an existing dataset', async () => {
        const gateway = createFakeGateway({ datasets: { milano: milanoRows() } });
        const result = await acquire(
            { mode: 'dataset', datasetId: 'milano', maxPlaces: 100, ignoredSearch: false },
            gateway,
        );
        if (result.status !== 'acquired') throw new Error(result.message);

        const validation = validateAndNormalize(result.rows, { maxPlaces: 100 });
        expect(validation.status === 'accepted' && validation.places.length).toBe(100);
    });
});
