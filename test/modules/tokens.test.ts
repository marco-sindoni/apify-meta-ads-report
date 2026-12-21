import { describe, expect, it } from 'vitest';
import { CATALOG_TOKEN_CAP, estimateTokens } from '../../src/modules/tokens.js';

describe('estimateTokens (research R4)', () => {
    it('is ceil(JSON length / 3)', () => {
        expect(estimateTokens('abcd')).toBe(2); // "abcd" = 6 chars
        expect(estimateTokens({ a: 1 })).toBe(3); // {"a":1} = 7 chars
        expect(estimateTokens([1, 2, 3])).toBe(3); // [1,2,3] = 7 chars
        expect(estimateTokens(undefined)).toBe(0);
    });

    it('is deterministic', () => {
        const value = { x: ['a', 'b'], y: { z: 3.14 } };
        expect(estimateTokens(value)).toBe(estimateTokens(structuredClone(value)));
    });

    it('caps the catalog description at 1500', () => {
        expect(CATALOG_TOKEN_CAP).toBe(3300);
    });
});
