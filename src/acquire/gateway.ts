import { Actor } from 'apify';
import { ACQUIRE } from './constants.js';
import type { ScraperInput } from './types.js';

/** Outcome of a finished scraper run. */
export interface ScraperRun {
    runId: string;
    /** Apify run status, e.g. SUCCEEDED, FAILED, TIMED-OUT, ABORTED. */
    status: string;
    datasetId: string;
}

/**
 * Everything the acquisition needs from the Apify platform (research R7).
 * Deliberately has no charging method: the acquisition never charges (FR-014).
 */
export interface ApifyGateway {
    /** Starts the scraper as a child run aborted with this run, and waits for it to finish. */
    runScraper(input: ScraperInput, options: { timeoutSecs: number; maxTotalChargeUsd?: number }): Promise<ScraperRun>;
    /** The scraper's public Store record (price list included), or undefined when it cannot be read (spec 010 R4). */
    getScraperListing(): Promise<unknown>;
    /** True when the customer is on a paid Apify plan (`APIFY_USER_IS_PAYING`). */
    userIsPaying(): boolean;
    /** Dataset metadata, or undefined when it does not exist or is not accessible. */
    getDataset(datasetId: string): Promise<{ id: string; itemCount: number } | undefined>;
    /** First `limit` items of a dataset, in dataset order. */
    listItems(datasetId: string, limit: number): Promise<unknown[]>;
    /** Seconds left before this run times out, or undefined when it has no timeout (local runs). */
    secondsLeft(): number | undefined;
}

/** HTTP statuses that mean "this dataset is not there for you" rather than a platform failure. */
const NOT_ACCESSIBLE = new Set([401, 403, 404]);

function statusCodeOf(err: unknown): number | undefined {
    if (typeof err !== 'object' || err === null || !('statusCode' in err)) return undefined;
    return typeof err.statusCode === 'number' ? err.statusCode : undefined;
}

/**
 * Real gateway on the Apify SDK (research R3–R5). Runs with this run's token, so the scraper runs and is billed on
 * the account of the user who started the actor. Excluded from unit tests: no network there.
 */
export function createApifyGateway(): ApifyGateway {
    return {
        async runScraper(input, { timeoutSecs, maxTotalChargeUsd }) {
            const run = await Actor.call(ACQUIRE.scraperActorId, input, {
                abortWithParent: true,
                timeout: timeoutSecs,
                ...(maxTotalChargeUsd !== undefined ? { maxTotalChargeUsd } : {}),
            });
            return { runId: run.id, status: run.status, datasetId: run.defaultDatasetId };
        },
        async getDataset(datasetId) {
            try {
                const dataset = await Actor.apifyClient.dataset(datasetId).get();
                return dataset ? { id: dataset.id, itemCount: dataset.itemCount } : undefined;
            } catch (err) {
                const statusCode = statusCodeOf(err);
                if (statusCode !== undefined && NOT_ACCESSIBLE.has(statusCode)) return undefined;
                throw err;
            }
        },
        async listItems(datasetId, limit) {
            const { items } = await Actor.apifyClient.dataset(datasetId).listItems({ limit });
            return items;
        },
        async getScraperListing() {
            let timer: NodeJS.Timeout | undefined;
            const timeout = new Promise<undefined>((resolve) => {
                timer = setTimeout(() => resolve(undefined), ACQUIRE.scraperListingTimeoutSecs * 1000);
            });
            try {
                return await Promise.race([Actor.apifyClient.actor(ACQUIRE.scraperActorId).get(), timeout]);
            } catch {
                return undefined;
            } finally {
                clearTimeout(timer);
            }
        },
        userIsPaying() {
            return Actor.configuration.userIsPaying === true;
        },
        secondsLeft() {
            const timeoutAt = Actor.configuration.timeoutAt;
            return timeoutAt ? (timeoutAt.getTime() - Date.now()) / 1000 : undefined;
        },
    };
}
