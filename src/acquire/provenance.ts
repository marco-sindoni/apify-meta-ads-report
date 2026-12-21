import { ACQUIRE } from './constants.js';
import type { ScraperRun } from './gateway.js';
import type { DataProvenance, SearchRequest } from './types.js';

/** Provenance of rows produced by our own scraper run (FR-016). */
export function searchProvenance(request: SearchRequest, run: ScraperRun, rowsReceived: number): DataProvenance {
    return {
        mode: 'search',
        searchTerms: [...request.searchTerms],
        location: request.location,
        language: ACQUIRE.scraperLanguage,
        maxPlaces: request.maxPlaces,
        scraperRunId: run.runId,
        datasetId: run.datasetId,
        rowsReceived,
        acquiredAt: new Date().toISOString(),
    };
}

/** String values of a field across rows, in order of first appearance, with their counts. */
function countStrings(rows: readonly unknown[], field: string): Map<string, number> {
    const counts = new Map<string, number>();
    for (const row of rows) {
        if (typeof row !== 'object' || row === null) continue;
        const value = (row as Record<string, unknown>)[field];
        if (typeof value !== 'string' || value.trim() === '') continue;
        counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    return counts;
}

/**
 * Provenance of an existing dataset (FR-016, research R6): search terms and language are derived from the
 * rows' `searchString` and `language` fields when present; the location is not, the rows hold no reliable one.
 */
export function datasetProvenance(
    dataset: { id: string; maxPlaces: number },
    rows: readonly unknown[],
): DataProvenance {
    const terms = [...countStrings(rows, 'searchString').keys()];
    const languages = [...countStrings(rows, 'language').entries()].sort((a, b) => b[1] - a[1]);
    return {
        mode: 'dataset',
        ...(terms.length ? { searchTerms: terms } : {}),
        ...(languages[0] ? { language: languages[0][0] } : {}),
        maxPlaces: dataset.maxPlaces,
        datasetId: dataset.id,
        rowsReceived: rows.length,
        acquiredAt: new Date().toISOString(),
    };
}
