import { describe, expect, it } from 'vitest';
import { availableFields, columnFormat, placeholderFormat } from '../../src/compose/layout/fields.js';
import { createCatalog } from '../../src/modules/index.js';
import { createResultStore } from '../../src/modules/store.js';
import { italian } from './helpers.js';

const catalog = createCatalog();
const store = createResultStore();
catalog.run({ module: 'longevity', params: { minDays: 10 } }, italian.ads, italian.quality, store);
catalog.run({ module: 'messaging' }, italian.ads, italian.quality, store);

describe('availableFields', () => {
    it('lists the declared columns of a table and key, label, count of an aggregate', () => {
        const table = availableFields('longevity.ads', store, catalog);
        expect(table?.kind).toBe('table');
        expect(table?.fields).toEqual(expect.arrayContaining(['advertiser', 'daysRunning', 'libraryUrl']));
        expect(availableFields('messaging.offerCounts', store, catalog)).toEqual({
            kind: 'aggregate',
            fields: ['key', 'label', 'count'],
        });
    });

    it('lists metric names, note fields and setting names', () => {
        expect(availableFields('longevity.metrics', store, catalog)?.fields).toContain('activeAds');
        expect(availableFields('longevity.notes', store, catalog)?.fields).toEqual(['code', 'message']);
        expect(availableFields('longevity.params', store, catalog)?.fields).toContain('minDays');
    });

    it('has no fields for scalars and nothing for unknown keys', () => {
        expect(availableFields('longevity.metrics.activeAds', store, catalog)).toEqual({ kind: 'scalar', fields: [] });
        expect(availableFields('longevity.adz', store, catalog)).toBeUndefined();
        expect(availableFields('other.ads', store, catalog)).toBeUndefined();
    });
});

describe('formats', () => {
    it('come from the declarations', () => {
        expect(columnFormat('longevity.ads', 'daysRunning', store, catalog)).toBe('count');
        expect(columnFormat('longevity.byAdvertiser', 'medianDays', store, catalog)).toBe('decimal');
        expect(columnFormat('longevity.ads', 'advertiser', store, catalog)).toBeUndefined();
        expect(columnFormat('messaging.offerCounts', 'count', store, catalog)).toBe('count');
        expect(placeholderFormat('longevity.metrics.over90Share', store, catalog)).toBe('percent');
        expect(placeholderFormat('longevity.params.minDays', store, catalog)).toBe('count');
    });
});
