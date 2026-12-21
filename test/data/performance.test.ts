import { describe, expect, it } from 'vitest';
import { validateAndNormalize } from '../../src/data/index.js';
import { milanoRows } from './helpers.js';

/** 1,000 places: the Milano rows replicated with new placeIds. */
export function thousandPlaces(): Array<Record<string, unknown>> {
    const base = milanoRows();
    return Array.from({ length: 1000 }, (_, i) => ({ ...base[i % base.length], placeId: `perf-${i}` }));
}

describe('performance (SC-004)', () => {
    it('validates and normalizes 1,000 places in under 5 s', () => {
        const rows = thousandPlaces();
        const started = performance.now();
        const result = validateAndNormalize(rows);
        const elapsed = performance.now() - started;
        expect(result.status).toBe('accepted');
        if (result.status === 'accepted') expect(result.places).toHaveLength(1000);
        expect(elapsed).toBeLessThan(5000);
    });
});
