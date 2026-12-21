import type { ScraperRun } from './gateway.js';
import type { DataProvenance, SearchRequest } from './types.js';

/** Provenance of rows produced by our own scraper run. */
export function searchProvenance(request: SearchRequest, run: ScraperRun, rowsReceived: number): DataProvenance {
    const { sources } = request;
    return {
        mode: 'search',
        ...(sources.kind === 'advertisers'
            ? { advertisers: [...sources.urls] }
            : { keyword: sources.keyword, country: sources.country }),
        activeStatus: request.activeStatus,
        maxAds: request.maxAds,
        scraperRunId: run.runId,
        datasetId: run.datasetId,
        rowsReceived,
        acquiredAt: new Date().toISOString(),
    };
}

/** Provenance of an existing dataset. */
export function datasetProvenance(dataset: { id: string; maxAds: number }, rows: readonly unknown[]): DataProvenance {
    return {
        mode: 'dataset',
        maxAds: dataset.maxAds,
        datasetId: dataset.id,
        rowsReceived: rows.length,
        acquiredAt: new Date().toISOString(),
    };
}
