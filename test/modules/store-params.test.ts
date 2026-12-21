import { describe, expect, it } from 'vitest';
import { createCatalog, createResultStore } from '../../src/modules/index.js';
import { milano } from './helpers.js';

describe('store params (spec 004, research R8)', () => {
    const data = milano();
    const catalog = createCatalog();

    it('exposes the effective params of a run under <runId>.params', () => {
        const store = createResultStore();
        const outcome = catalog.run(
            { module: 'leads', params: { minReviews: 50, categories: ['Farmacia'] } },
            data.places,
            data.quality,
            store,
        );
        expect(outcome.status).toBe('ok');
        expect(store.get('leads.params')).toMatchObject({ minReviews: 50, topK: 10, categories: ['Farmacia'] });
        expect(store.get('leads.params.minReviews')).toBe(50);
        expect(store.get('leads.params.topK')).toBe(10);
        expect(store.params('leads')).toMatchObject({ minReviews: 50 });
    });

    it('lists only numeric values as placeholder keys', () => {
        const store = createResultStore();
        catalog.run({ module: 'leads' }, data.places, data.quality, store);
        const numeric = store.numericKeys();
        expect(numeric).toContain('leads.metrics.leadCount');
        expect(numeric).toContain('leads.params.minReviews');
        expect(numeric).not.toContain('leads.params.categories');
        expect(numeric).not.toContain('leads.all');
        expect(numeric).not.toContain('leads.metrics');
    });

    it('keeps the 003 keys unchanged', () => {
        const store = createResultStore();
        catalog.run({ module: 'leads' }, data.places, data.quality, store);
        for (const key of ['leads.all', 'leads.byGap', 'leads.byCategory', 'leads.metrics', 'leads.notes']) {
            expect(store.has(key)).toBe(true);
        }
    });
});
