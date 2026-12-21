import { describe, expect, it } from 'vitest';
import { availableFields, columnFormat, placeholderFormat } from '../../src/compose/layout/fields.js';
import { createCatalog } from '../../src/modules/index.js';
import { createResultStore } from '../../src/modules/store.js';
import { milano } from '../modules/helpers.js';

const catalog = createCatalog();
const mi = milano();
const store = createResultStore();
catalog.run({ module: 'leads', params: { minReviews: 10 } }, mi.places, mi.quality, store);

describe('availableFields (spec 005, research R6)', () => {
    it('lists the declared columns of a table', () => {
        const f = availableFields('leads.all', store, catalog);
        expect(f?.kind).toBe('table');
        expect(f?.fields).toContain('reviewsCount');
        expect(f?.fields).not.toContain('reviews');
        expect(f?.fields).toContain('lat');
    });
    it('lists key, label and count for aggregates', () => {
        expect(availableFields('leads.byCategory', store, catalog)).toEqual({
            kind: 'aggregate',
            fields: ['key', 'label', 'count'],
        });
    });
    it('lists metric names, note fields and param names', () => {
        expect(availableFields('leads.metrics', store, catalog)?.fields).toContain('leadCount');
        expect(availableFields('leads.notes', store, catalog)?.fields).toEqual(['code', 'message']);
        expect(availableFields('leads.params', store, catalog)?.fields).toContain('minReviews');
    });
    it('has no fields for scalars and nothing for unknown keys', () => {
        expect(availableFields('leads.metrics.leadCount', store, catalog)).toEqual({ kind: 'scalar', fields: [] });
        expect(availableFields('leads.allz', store, catalog)).toBeUndefined();
        expect(availableFields('other.all', store, catalog)).toBeUndefined();
    });
});

describe('formats (research R3)', () => {
    it('come from the declarations', () => {
        expect(columnFormat('leads.all', 'rating', store, catalog)).toBe('rating');
        expect(columnFormat('leads.all', 'reviewsCount', store, catalog)).toBe('count');
        expect(columnFormat('leads.all', 'name', store, catalog)).toBeUndefined();
        expect(columnFormat('leads.byGap', 'count', store, catalog)).toBe('count');
        expect(placeholderFormat('leads.metrics.withoutWebsiteShare', store, catalog)).toBe('percent');
        expect(placeholderFormat('leads.metrics.leadCount', store, catalog)).toBe('count');
        expect(placeholderFormat('leads.params.minReviews', store, catalog)).toBe('count');
    });
});
