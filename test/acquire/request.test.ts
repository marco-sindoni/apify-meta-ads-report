import { describe, expect, it } from 'vitest';
import { toAcquisitionRequest } from '../../src/acquire/request.js';
import { parseInput } from '../../src/input.js';

describe('toAcquisitionRequest', () => {
    it('uses dataset mode when only a dataset ID is given', () => {
        expect(toAcquisitionRequest(parseInput({ datasetId: 'abc' }))).toEqual({
            mode: 'dataset',
            datasetId: 'abc',
            maxPlaces: 100,
            ignoredSearch: false,
        });
    });

    it('uses search mode with search terms and a location', () => {
        expect(
            toAcquisitionRequest(parseInput({ searchTerms: ['gym'], location: 'Bergamo, Italy', maxPlaces: 50 })),
        ).toEqual({
            mode: 'search',
            searchTerms: ['gym'],
            location: 'Bergamo, Italy',
            maxPlaces: 50,
        });
    });

    it('prefers the dataset when both are given and flags the ignored search', () => {
        const request = toAcquisitionRequest(
            parseInput({ datasetId: 'abc', searchTerms: ['gym'], location: 'Bergamo, Italy' }),
        );
        expect(request).toMatchObject({ mode: 'dataset', datasetId: 'abc', ignoredSearch: true });
    });
});
