import { ACQUIRE } from './constants.js';
import type { ApifyGateway } from './gateway.js';
import { datasetProvenance } from './provenance.js';
import type { AcquisitionResult, DatasetRequest } from './types.js';

/** Rows read in dataset mode: room for closed places, duplicates and invalid rows, within a hard ceiling (FR-010). */
export function datasetReadCap(maxPlaces: number): number {
    return Math.min(maxPlaces * ACQUIRE.datasetReadFactor, ACQUIRE.maxDatasetRows);
}

/** Dataset mode: reads an existing dataset, never starts the scraper (FR-010, FR-011, FR-013). */
export async function acquireFromDataset(request: DatasetRequest, gateway: ApifyGateway): Promise<AcquisitionResult> {
    const { datasetId } = request;
    const dataset = await gateway.getDataset(datasetId);
    if (!dataset) {
        return {
            status: 'failed',
            reason: 'dataset-not-found',
            message:
                `Dataset "${datasetId}" was not found, or this run cannot access it. ` +
                'Check the dataset ID (or "username~dataset-name") in the Storage tab of the Apify Console.',
            details: { datasetId },
        };
    }
    if (dataset.itemCount === 0) {
        return {
            status: 'failed',
            reason: 'dataset-empty',
            message: `Dataset "${datasetId}" is empty. Pass a dataset produced by a Google Maps Scraper run with results.`,
            details: { datasetId },
        };
    }

    const rows = await gateway.listItems(dataset.id, datasetReadCap(request.maxPlaces));
    return {
        status: 'acquired',
        rows,
        provenance: datasetProvenance({ id: dataset.id, maxPlaces: request.maxPlaces }, rows),
    };
}
