import { ACQUIRE } from './constants.js';
import type { ApifyGateway } from './gateway.js';
import { searchProvenance } from './provenance.js';
import { sourceCount } from './request.js';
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

/**
 * Keeps at most `perSource` ads for each input URL (the scraper may return up to 30 more) and every error row,
 * so one advertiser with many ads never crowds out the others (plan R3).
 */
export function capPerSource(rows: readonly unknown[], perSource: number): unknown[] {
    const counts = new Map<string, number>();
    return rows.filter((row) => {
        const r = (typeof row === 'object' && row !== null ? row : {}) as Record<string, unknown>;
        if (typeof r.error === 'string') return true;
        const key = typeof r.url === 'string' ? r.url : typeof r.inputUrl === 'string' ? r.inputUrl : '';
        const n = counts.get(key) ?? 0;
        if (n >= perSource) return false;
        counts.set(key, n + 1);
        return true;
    });
}

/** Search mode: one scraper run, then at most `perSource` ads per input URL (FR-006, FR-007). */
export async function acquireBySearch(request: SearchRequest, gateway: ApifyGateway): Promise<AcquisitionResult> {
    const timeoutSecs = scraperTimeoutSecs(gateway.secondsLeft());
    if (timeoutSecs < ACQUIRE.minScraperSecs) {
        return {
            status: 'failed',
            reason: 'insufficient-time',
            message:
                `Not enough time left to run the Meta Ad Library scraper: ${Math.max(timeoutSecs, 0)} seconds available, ` +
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
                `the Meta Ad Library scraper could not be started: ${platformMessage}. ` +
                'Check your Apify account (credit, plan limits) and try again.',
            details: { platformMessage },
        };
    }

    if (run.status !== 'SUCCEEDED') {
        return {
            status: 'failed',
            reason: 'scraper-failed',
            message:
                `the Meta Ad Library scraper run ${run.runId} ended with status ${run.status}, so there is no data to report on. ` +
                'Open that run in the Apify Console to see why, then try again.',
            details: { runId: run.runId, status: run.status },
        };
    }

    const sources = sourceCount(request);
    const readCap = request.maxAds + sources * (ACQUIRE.scraperOvershootPerSource + 1);
    const rows = capPerSource(await gateway.listItems(run.datasetId, readCap), request.perSource);
    if (rows.length === 0) {
        return {
            status: 'failed',
            reason: 'no-results',
            message:
                request.sources.kind === 'advertisers'
                    ? 'The Meta Ad Library returned no ads for the given pages. Check that the URLs are public Facebook pages ' +
                      'that run ads (or set "activeStatus" to "all" to include ads that ended) and try again.'
                    : `The Meta Ad Library returned no ads for "${request.sources.keyword}" in ${request.sources.country}. ` +
                      'Try a broader keyword or "country": "ALL", or set "activeStatus" to "all".',
            details: { sources: request.sources, runId: run.runId },
        };
    }

    return {
        status: 'acquired',
        rows,
        provenance: searchProvenance(request, run, rows.length),
    };
}
