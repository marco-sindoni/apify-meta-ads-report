import { ACQUIRE } from './constants.js';
import type { ApifyGateway } from './gateway.js';
import { searchProvenance } from './provenance.js';
import { buildScraperInput } from './scraper-input.js';
import type { AcquisitionResult, SearchRequest } from './types.js';

/**
 * Seconds the scraper may run: at most `scraperMaxSecs`, and never past this run's timeout minus a margin
 * for the later stages (FR-008, research R4).
 */
export function scraperTimeoutSecs(secondsLeft: number | undefined): number {
    if (secondsLeft === undefined) return ACQUIRE.scraperMaxSecs;
    return Math.min(ACQUIRE.scraperMaxSecs, Math.floor(secondsLeft - ACQUIRE.safetyMarginSecs));
}

/** Search mode: one scraper run, then at most `maxPlaces` rows of its dataset (FR-005…FR-008, FR-013). */
export async function acquireBySearch(request: SearchRequest, gateway: ApifyGateway): Promise<AcquisitionResult> {
    const timeoutSecs = scraperTimeoutSecs(gateway.secondsLeft());
    if (timeoutSecs < ACQUIRE.minScraperSecs) {
        return {
            status: 'failed',
            reason: 'insufficient-time',
            message:
                `Not enough time left to run Google Maps Scraper: ${Math.max(timeoutSecs, 0)} seconds available, ` +
                `at least ${ACQUIRE.minScraperSecs} needed. Start the run again with a longer timeout.`,
            details: { availableSecs: Math.max(timeoutSecs, 0), minScraperSecs: ACQUIRE.minScraperSecs },
        };
    }

    let run;
    try {
        run = await gateway.runScraper(buildScraperInput(request), {
            timeoutSecs,
            ...(request.maxTotalChargeUsd !== undefined ? { maxTotalChargeUsd: request.maxTotalChargeUsd } : {}),
        });
    } catch (err) {
        const platformMessage = err instanceof Error ? err.message : String(err);
        return {
            status: 'failed',
            reason: 'scraper-start-failed',
            message:
                `Google Maps Scraper could not be started: ${platformMessage}. ` +
                'Check your Apify account (credit, plan limits) and try again.',
            details: { platformMessage },
        };
    }

    if (run.status !== 'SUCCEEDED') {
        return {
            status: 'failed',
            reason: 'scraper-failed',
            message:
                `Google Maps Scraper run ${run.runId} ended with status ${run.status}, so there is no data to report on. ` +
                'Open that run in the Apify Console to see why, then try again.',
            details: { runId: run.runId, status: run.status },
        };
    }

    const rows = await gateway.listItems(run.datasetId, request.maxPlaces);
    if (rows.length === 0) {
        return {
            status: 'failed',
            reason: 'no-results',
            message:
                `The search found no places for ${request.searchTerms.map((t) => `"${t}"`).join(', ')} ` +
                `in "${request.location}". Check the search terms and location (e.g. "Bergamo, Italy") and try again.`,
            details: { searchTerms: request.searchTerms, location: request.location, runId: run.runId },
        };
    }

    return {
        status: 'acquired',
        rows,
        provenance: searchProvenance(request, run, rows.length),
    };
}
