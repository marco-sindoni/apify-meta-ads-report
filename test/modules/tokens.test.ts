import { describe, expect, it } from 'vitest';
import { estimateTokens } from '../../src/modules/tokens.js';

describe('estimateTokens', () => {
    it('is ceil(JSON length / 3)', () => {
        expect(estimateTokens('abcd')).toBe(2); // "abcd" = 6 chars
        expect(estimateTokens({ a: 1 })).toBe(3); // {"a":1} = 7 chars
        expect(estimateTokens([1, 2, 3])).toBe(3); // [1,2,3] = 7 chars
        expect(estimateTokens(undefined)).toBe(0);
    });
});
