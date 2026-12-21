import { describe, expect, it } from 'vitest';
import { createCatalog, createResultStore } from '../../src/modules/index.js';
import { curious } from './helpers.js';

describe('store keys', () => {
    const data = curious();
    const store = createResultStore();
    const outcome = createCatalog().run(
        { module: 'longevity', params: { minDays: 50, advertisers: ['Gymshark'] } },
        data.ads,
        data.quality,
        store,
    );

    it('exposes the effective params of a run under <runId>.params', () => {
        expect(outcome.status).toBe('ok');
        expect(store.get('longevity.params')).toMatchObject({ minDays: 50, topK: 10, advertisers: ['Gymshark'] });
        expect(store.get('longevity.params.minDays')).toBe(50);
        expect(store.params('longevity')).toMatchObject({ minDays: 50 });
    });

    it('lists only numeric values as placeholder keys', () => {
        const numeric = store.numericKeys();
        expect(numeric).toContain('longevity.metrics.activeAds');
        expect(numeric).toContain('longevity.params.minDays');
        for (const key of ['longevity.params.advertisers', 'longevity.ads', 'longevity.metrics']) {
            expect(numeric).not.toContain(key);
        }
    });

    it('answers whether a key exists', () => {
        for (const key of ['longevity.ads', 'longevity.byAdvertiser', 'longevity.metrics', 'longevity.notes']) {
            expect(store.has(key), key).toBe(true);
        }
        expect(store.has('longevitz.ads')).toBe(false);
        expect(store.has('longevity.metrics.nope')).toBe(false);
    });
});
