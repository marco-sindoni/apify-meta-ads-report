import type { DataProvenance } from '../acquire/types.js';
import type { Composition } from '../compose/index.js';
import type { Place, QualityReport } from '../data/types.js';
import type { Catalog } from '../modules/catalog.js';
import { OUTPUT } from './constants.js';
import { compactValue } from './summary.js';

/** places.json, version 1 (data-model.md PlacesDetail). */
export interface PlacesDetail {
    formatVersion: 1;
    generatedAt: string;
    source: { kind: 'search'; searchTerms: string[]; location: string } | { kind: 'dataset'; datasetId: string };
    counts: {
        analyzed: number;
        rowsRead: number;
        invalid: number;
        permanentlyClosed: number;
        temporarilyClosed: number;
        duplicates: number;
        overLimit: number;
    };
    places: (Partial<Place> & { results: Record<string, Record<string, unknown>> })[];
}

export interface DetailsInput {
    places: readonly Place[];
    composition: Composition;
    quality: QualityReport;
    provenance: DataProvenance;
    catalog: Catalog;
    maxBytes?: number;
}

export interface BuiltDetails {
    json: string;
    detail: PlacesDetail;
    /** True when serviceHours and attributes were dropped to stay under the cap (research R6). */
    trimmed: boolean;
}

/** Per-place results of every executed table with a `placeKey`, by place id then run id (research R6). */
function placeResults(
    composition: Composition,
    catalog: Catalog,
): Map<string, Record<string, Record<string, unknown>>> {
    const byPlace = new Map<string, Record<string, Record<string, unknown>>>();
    for (const run of composition.runs) {
        for (const table of catalog.declaration(run.module).tables) {
            if (table.placeKey === undefined) continue;
            const rows = composition.store.get(`${run.runId}.${table.name}`);
            for (const row of Array.isArray(rows) ? rows : []) {
                const record = row as Record<string, unknown>;
                const id = record[table.placeKey];
                if (typeof id !== 'string') continue;
                const columns = table.placeColumns ?? [];
                // Long text is cut in the summary only; here the cell is kept whole except for { code } lists.
                const values = Object.fromEntries(
                    columns.map((c) => [c, compactValue(record[c] ?? null, Number.MAX_SAFE_INTEGER)]),
                );
                // The main table and the internal per-place table of a module go under the run id (spec 007).
                const key = table.name === 'all' || table.internal ? run.runId : `${run.runId}.${table.name}`;
                const entry = byPlace.get(id) ?? {};
                entry[key] = values;
                byPlace.set(id, entry);
            }
        }
    }
    return byPlace;
}

/** Builds places.json (FR-002). Over the cap, drops serviceHours and attributes and says so. */
export function buildPlacesDetail(input: DetailsInput): BuiltDetails {
    const { quality, provenance } = input;
    const results = placeResults(input.composition, input.catalog);
    const detail: PlacesDetail = {
        formatVersion: 1,
        generatedAt: provenance.acquiredAt,
        source:
            provenance.mode === 'search'
                ? { kind: 'search', searchTerms: provenance.searchTerms ?? [], location: provenance.location ?? '' }
                : { kind: 'dataset', datasetId: provenance.datasetId },
        counts: {
            analyzed: input.places.length,
            rowsRead: quality.rowsRead,
            invalid: quality.rowsInvalid,
            permanentlyClosed: quality.excluded.permanentlyClosed,
            temporarilyClosed: quality.excluded.temporarilyClosed,
            duplicates: quality.excluded.duplicates,
            overLimit: quality.truncatedByLimit,
        },
        places: input.places.map((p) => ({ ...p, results: results.get(p.id) ?? {} })),
    };
    const maxBytes = input.maxBytes ?? OUTPUT.detailsMaxBytes;
    let json = JSON.stringify(detail);
    if (Buffer.byteLength(json, 'utf8') <= maxBytes) return { json, detail, trimmed: false };
    detail.places = detail.places.map((p) => {
        const rest = { ...p };
        delete rest.serviceHours;
        delete rest.attributes;
        return rest;
    });
    json = JSON.stringify(detail);
    return { json, detail, trimmed: true };
}
