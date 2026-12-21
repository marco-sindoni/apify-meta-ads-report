import { describe, expect, it } from 'vitest';
import { makePlace } from '../helpers.js';
import { runWith } from './helpers.js';

describe('explore performance (SC-004)', () => {
    it('groups and lists 2,000 places in under one second', () => {
        const places = Array.from({ length: 2000 }, (_, i) =>
            makePlace({ category: `C${i % 40}`, postalCode: `P${i % 70}`, rating: 3 + (i % 20) / 10, reviewsCount: i }),
        );
        const start = performance.now();
        runWith(places, { groupBy: 'postalCode', sortBy: 'avgRating' });
        runWith(places, { groupBy: 'none', rating: { atLeast: 3.5 } });
        expect(performance.now() - start).toBeLessThan(1000);
    });
});
