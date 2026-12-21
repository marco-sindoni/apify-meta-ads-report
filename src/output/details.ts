import type { DataProvenance } from '../acquire/types.js';
import type { Composition } from '../compose/index.js';
import type { Ad, QualityReport } from '../data/types.js';
import type { Catalog } from '../modules/catalog.js';
import { OUTPUT } from './constants.js';
import { compactValue, outputSource, type RunSummary } from './summary.js';

/** ads.json, version 1. */
export interface AdsDetail {
    formatVersion: 1;
    generatedAt: string;
    source: RunSummary['source'];
    counts: RunSummary['ads'] & { analyzed: number };
    ads: (Omit<Ad, 'inputUrl'> & { results: Record<string, Record<string, unknown>> })[];
}

export interface DetailsInput {
    ads: readonly Ad[];
    composition: Composition;
    quality: QualityReport;
    provenance: DataProvenance;
    catalog: Catalog;
    maxBytes?: number;
}

export interface BuiltDetails {
    json: string;
    detail: AdsDetail;
    /** True when the reach breakdowns were dropped to stay under the cap. */
    trimmed: boolean;
}

/** Per-ad results of every executed table with an `adKey`, by ad id then run id. */
function adResults(composition: Composition, catalog: Catalog): Map<string, Record<string, Record<string, unknown>>> {
    const byAd = new Map<string, Record<string, Record<string, unknown>>>();
    for (const run of composition.runs) {
        for (const table of catalog.declaration(run.module).tables) {
            if (table.adKey === undefined) continue;
            const rows = composition.store.get(`${run.runId}.${table.name}`);
            for (const row of Array.isArray(rows) ? rows : []) {
                const record = row as Record<string, unknown>;
                const id = record[table.adKey];
                if (typeof id !== 'string') continue;
                const values = Object.fromEntries(
                    (table.adColumns ?? []).map((c) => [c, compactValue(record[c] ?? null, Number.MAX_SAFE_INTEGER)]),
                );
                // The internal per-ad table of a module goes under the run id.
                const key = table.internal ? run.runId : `${run.runId}.${table.name}`;
                byAd.set(id, { ...(byAd.get(id) ?? {}), [key]: values });
            }
        }
    }
    return byAd;
}

/** Builds ads.json (FR-020). Over the cap, drops the reach breakdowns and says so. */
export function buildAdsDetail(input: DetailsInput): BuiltDetails {
    const { quality, provenance } = input;
    const results = adResults(input.composition, input.catalog);
    const detail: AdsDetail = {
        formatVersion: 1,
        generatedAt: provenance.acquiredAt,
        source: outputSource(provenance),
        counts: {
            analyzed: input.ads.length,
            rowsRead: quality.rowsRead,
            invalid: quality.rowsInvalid,
            political: quality.excluded.political,
            scraperErrors: quality.excluded.errors,
            duplicates: quality.excluded.duplicates,
            overLimit: quality.truncatedByLimit,
        },
        ads: input.ads.map((ad) => {
            const row: Omit<Ad, 'inputUrl'> & { inputUrl?: unknown } = { ...ad };
            delete row.inputUrl;
            return { ...row, results: results.get(ad.id) ?? {} };
        }),
    };
    const maxBytes = input.maxBytes ?? OUTPUT.detailsMaxBytes;
    const json = JSON.stringify(detail);
    if (Buffer.byteLength(json, 'utf8') <= maxBytes) return { json, detail, trimmed: false };
    detail.ads = detail.ads.map((a) => ({ ...a, reachCountries: [], ageGenderReach: [] }));
    return { json: JSON.stringify(detail), detail, trimmed: true };
}
