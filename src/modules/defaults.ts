import type { Place, QualityReport } from '../data/types.js';
import type { Catalog } from './catalog.js';
import { createResultStore, type ResultStore } from './store.js';
import { COMPLETE_COLLECTION, type CollectionInfo } from './types.js';

export interface DefaultRunSummary {
    runId: string;
    module: string;
    metrics: Record<string, number>;
    notes: string[];
}

/** Runs every registered and available module with its default settings (FR-023, research R10). */
export function runDefaultModules(
    catalog: Catalog,
    places: readonly Place[],
    quality: QualityReport,
    collection: CollectionInfo = COMPLETE_COLLECTION,
): { store: ResultStore; summary: DefaultRunSummary[] } {
    const store = createResultStore();
    const summary: DefaultRunSummary[] = [];
    for (const module of catalog.moduleIds()) {
        if (!quality.modules[module]?.available) continue;
        if (catalog.declaration(module).inDefaultReport === false) continue;
        const outcome = catalog.run({ module }, places, quality, store, collection);
        if (outcome.status !== 'ok') continue;
        const pkg = store.composerPackage(outcome.runId);
        summary.push({ runId: outcome.runId, module, metrics: pkg.metrics, notes: pkg.notes.map((n) => n.code) });
    }
    return { store, summary };
}
