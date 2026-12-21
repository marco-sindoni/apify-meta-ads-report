import type { ActorInput } from '../input.js';
import type { AcquisitionRequest } from './types.js';

/** Picks the acquisition mode from a validated input (FR-001): a dataset ID wins over a search. */
export function toAcquisitionRequest(input: ActorInput): AcquisitionRequest {
    const searchTerms = input.searchTerms ?? [];
    if (input.datasetId) {
        return {
            mode: 'dataset',
            datasetId: input.datasetId,
            maxPlaces: input.maxPlaces,
            ignoredSearch: searchTerms.length > 0,
        };
    }
    if (searchTerms.length === 0 || !input.location) {
        // parseInput guarantees this never happens; a bug if it does.
        throw new Error('Input has neither a dataset ID nor search terms with a location.');
    }
    return { mode: 'search', searchTerms, location: input.location, maxPlaces: input.maxPlaces };
}
