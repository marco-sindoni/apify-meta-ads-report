import { INPUT_LIMITS, requestedAds, type ActorInput } from '../input.js';
import type { AcquisitionRequest } from './types.js';

/** Picks the acquisition mode from a validated input (FR-001): dataset, then advertisers, then keyword. */
export function toAcquisitionRequest(input: ActorInput): AcquisitionRequest {
    if (input.datasetId) {
        return {
            mode: 'dataset',
            datasetId: input.datasetId,
            maxAds: INPUT_LIMITS.datasetMaxAds,
            ignoredSearch: Boolean(input.advertisers?.length || input.keyword),
        };
    }
    const maxAds = requestedAds(input);
    if (input.advertisers?.length) {
        return {
            mode: 'search',
            sources: { kind: 'advertisers', urls: [...input.advertisers] },
            perSource: input.maxAdsPerAdvertiser,
            maxAds,
            activeStatus: input.activeStatus,
        };
    }
    if (!input.keyword) {
        // parseInput guarantees this never happens; a bug if it does.
        throw new Error('Input has neither a dataset ID, advertisers nor a keyword.');
    }
    return {
        mode: 'search',
        sources: { kind: 'keyword', keyword: input.keyword, country: input.country },
        perSource: input.maxAds,
        maxAds,
        activeStatus: input.activeStatus,
    };
}

/** Number of source URLs of a search: advertisers, or 1 for a keyword. */
export function sourceCount(request: { sources: { kind: string; urls?: string[] } }): number {
    return request.sources.kind === 'advertisers' ? (request.sources.urls?.length ?? 1) : 1;
}
