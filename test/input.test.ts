import { describe, expect, it } from 'vitest';
import { parseInput, parseInputOrError } from '../src/input.js';

describe('parseInput', () => {
    it('accepts search mode and applies the default limit', () => {
        const input = parseInput({ searchTerms: ['gym'], location: 'Bergamo, Italy' });
        expect(input.maxPlaces).toBe(100);
    });

    it('accepts dataset mode', () => {
        expect(parseInput({ datasetId: 'abc123' }).datasetId).toBe('abc123');
    });

    it('rejects input with neither a dataset nor a search', () => {
        expect(() => parseInput({ question: 'Where should I open a gym?' })).toThrow();
    });

    it('rejects a limit above the hard maximum', () => {
        expect(() => parseInput({ datasetId: 'x', maxPlaces: 5000 })).toThrow();
    });
});

describe('search terms cleaning', () => {
    it('trims terms, drops empty ones and case-insensitive duplicates, keeping the first spelling', () => {
        const input = parseInput({
            searchTerms: ['gym', ' gym ', '', '  ', 'Gym', 'Yoga studio'],
            location: 'Bergamo',
        });
        expect(input.searchTerms).toEqual(['gym', 'Yoga studio']);
    });

    it('treats a list of only empty terms as no search', () => {
        const result = parseInputOrError({ searchTerms: ['', ' '], location: 'Bergamo' });
        expect(result.ok).toBe(false);
    });
});

describe('parseInputOrError', () => {
    const message = (raw: unknown) => {
        const result = parseInputOrError(raw);
        if (result.ok) throw new Error('expected an input error');
        return result.message;
    };

    it('returns the parsed input when it is valid', () => {
        expect(parseInputOrError({ datasetId: 'abc' })).toMatchObject({ ok: true, input: { datasetId: 'abc' } });
    });

    it('asks for the location when search terms have none', () => {
        const text = message({ searchTerms: ['gym'] });
        expect(text).toMatch(/"location" is required/);
        expect(text).toContain('Bergamo, Italy');
    });

    it('treats a blank location as missing', () => {
        expect(message({ searchTerms: ['gym'], location: '  ' })).toMatch(/"location" is required/);
    });

    it('names both options when there is neither a dataset nor a search', () => {
        const text = message({ question: 'Where should I open a gym?' });
        expect(text).toContain('"datasetId"');
        expect(text).toContain('"searchTerms"');
        expect(text).toContain('"location"');
    });

    it.each([5000, 5, 10.5])('explains the allowed range for maxPlaces = %s', (maxPlaces) => {
        const text = message({ datasetId: 'x', maxPlaces });
        expect(text).toContain('"maxPlaces"');
        expect(text).toContain('10');
        expect(text).toContain('1000');
    });

    it('accepts a dataset with a location-less search, since the dataset wins', () => {
        expect(parseInputOrError({ datasetId: 'abc', searchTerms: ['gym'] }).ok).toBe(true);
    });

    it('never leaks raw validation output', () => {
        for (const raw of [
            {},
            { searchTerms: ['gym'] },
            { datasetId: 'x', maxPlaces: 'many' },
            { searchTerms: 'gym' },
        ]) {
            const text = message(raw);
            expect(text).not.toMatch(/invalid_type|too_big|too_small|"code"|"path"|expected/i);
        }
    });
});

describe('question length (spec 004, FR-001)', () => {
    it('accepts 500 characters', () => {
        expect(parseInput({ datasetId: 'x', question: 'a'.repeat(500) }).question).toHaveLength(500);
    });

    it('rejects 501 characters with a clear message', () => {
        const result = parseInputOrError({ datasetId: 'x', question: 'a'.repeat(501) });
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.message).toContain('at most 500 characters');
    });

    it('treats a blank question as absent', () => {
        expect(parseInput({ datasetId: 'x', question: '   ' }).question).toBeUndefined();
    });
});
