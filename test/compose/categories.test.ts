import { describe, expect, it } from 'vitest';
import { buildCategoryList } from '../../src/compose/categories.js';
import { makePlace, milano, newYork } from '../modules/helpers.js';

describe('category list (research R5)', () => {
    it('counts primary and additional categories once per place, most frequent first', () => {
        const places = [
            makePlace({ category: 'Pharmacy', categories: ['Pharmacy', 'Drugstore'] }),
            makePlace({ category: 'pharmacy', categories: ['Pharmacy'] }),
            makePlace({ category: 'Bakery', categories: ['Bakery', 'Cafe'] }),
        ];
        const list = buildCategoryList(places);
        expect(list.categories).toEqual([
            { name: { untrusted: 'Pharmacy' }, places: 2 },
            { name: { untrusted: 'Bakery' }, places: 1 },
            { name: { untrusted: 'Cafe' }, places: 1 },
            { name: { untrusted: 'Drugstore' }, places: 1 },
        ]);
        expect(list).toMatchObject({ total: 4, partial: false });
    });

    it('lists Milan categories with Farmacia first', () => {
        const list = buildCategoryList(milano().places);
        expect(list.categories[0]).toEqual({ name: { untrusted: 'Farmacia' }, places: expect.any(Number) });
        expect(list.categories.every((c) => typeof c.name.untrusted === 'string')).toBe(true);
    });

    it('limits New York to 40 categories and says the list is partial', () => {
        const list = buildCategoryList(newYork().places);
        expect(list.total).toBeGreaterThan(40);
        expect(list.categories).toHaveLength(40);
        expect(list.partial).toBe(true);
        const smaller = buildCategoryList(newYork().places, 10);
        expect(smaller.categories).toHaveLength(10);
        expect(smaller.categories[0]).toEqual(list.categories[0]);
    });
});
