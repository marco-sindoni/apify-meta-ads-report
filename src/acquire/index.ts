import { acquireFromDataset } from './dataset.js';
import type { ApifyGateway } from './gateway.js';
import { acquireBySearch } from './search.js';
import type { AcquisitionRequest, AcquisitionResult } from './types.js';

/**
 * Acquires the scraper rows for a request (spec 002). Never charges and never throws on expected failures
 * (bad dataset, failed scraper, no results): those become a `failed` result (contracts/acquire.md).
 */
export async function acquire(request: AcquisitionRequest, gateway: ApifyGateway): Promise<AcquisitionResult> {
    return request.mode === 'search' ? acquireBySearch(request, gateway) : acquireFromDataset(request, gateway);
}

// Public API (contracts/acquire.md).
export { ACQUIRE } from './constants.js';
export { toAcquisitionRequest } from './request.js';
export { buildScraperInput } from './scraper-input.js';
export { createApifyGateway, type ApifyGateway, type ScraperRun } from './gateway.js';
export * from './types.js';
