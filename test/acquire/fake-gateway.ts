import type { ApifyGateway, ScraperRun } from '../../src/acquire/gateway.js';
import type { ScraperInput } from '../../src/acquire/types.js';

export interface FakeGatewayOptions {
    /** Datasets by ID. */
    datasets?: Record<string, unknown[]>;
    /** Rows the scraper produces (stored as dataset `scraper-dataset`). */
    scraperRows?: unknown[];
    scraperStatus?: string;
    /** When set, runScraper throws this error. */
    scraperStartError?: Error;
    secondsLeft?: number | undefined;
    /** Store record returned by getScraperListing; an Error makes it resolve undefined as the real one does. */
    scraperListing?: unknown;
    userIsPaying?: boolean;
}

export interface FakeGatewayCalls {
    runScraper: Array<{ input: ScraperInput; timeoutSecs: number; maxTotalChargeUsd?: number }>;
    getScraperListing: number;
    getDataset: string[];
    listItems: Array<{ datasetId: string; limit: number }>;
}

/** In-memory ApifyGateway for tests: serves fixtures, records every call, never touches the network. */
export function createFakeGateway(options: FakeGatewayOptions = {}): ApifyGateway & { calls: FakeGatewayCalls } {
    const datasets: Record<string, unknown[]> = { ...options.datasets };
    if (options.scraperRows) datasets['scraper-dataset'] = options.scraperRows;
    const calls: FakeGatewayCalls = { runScraper: [], getScraperListing: 0, getDataset: [], listItems: [] };

    return {
        calls,
        async runScraper(input, { timeoutSecs, maxTotalChargeUsd }): Promise<ScraperRun> {
            calls.runScraper.push({
                input,
                timeoutSecs,
                ...(maxTotalChargeUsd !== undefined ? { maxTotalChargeUsd } : {}),
            });
            if (options.scraperStartError) throw options.scraperStartError;
            datasets['scraper-dataset'] ??= [];
            return { runId: 'scraper-run', status: options.scraperStatus ?? 'SUCCEEDED', datasetId: 'scraper-dataset' };
        },
        async getDataset(datasetId) {
            calls.getDataset.push(datasetId);
            const rows = datasets[datasetId];
            return rows ? { id: datasetId, itemCount: rows.length } : undefined;
        },
        async listItems(datasetId, limit) {
            calls.listItems.push({ datasetId, limit });
            return (datasets[datasetId] ?? []).slice(0, limit);
        },
        async getScraperListing() {
            calls.getScraperListing++;
            return options.scraperListing instanceof Error ? undefined : options.scraperListing;
        },
        userIsPaying: () => options.userIsPaying ?? false,
        secondsLeft: () => options.secondsLeft,
    };
}
