import { Actor } from 'apify';
import type { TelemetryConfig } from './config.js';
import { datasetName, type TelemetryRecord } from './record.js';

/** Longest the run waits for the record (spec 013 FR-007). */
export const TELEMETRY_TIMEOUT_MS = 5_000;

export interface TelemetrySink {
    write(record: TelemetryRecord): Promise<void>;
}

/** The two client calls the sink uses: a seam for tests. */
export interface TelemetryClient {
    datasets(): { getOrCreate(name: string): Promise<{ id: string }> };
    dataset(id: string): { pushItems(items: Record<string, unknown>): Promise<void> };
}

interface Logger {
    warning(message: string, data?: Record<string, unknown>): void;
}

/**
 * Appends the record to the operator's dataset of the month, with the operator's scoped token (research R2, R3):
 * a client of its own, one retry and short timeouts (research R6), never the run's token.
 */
export function createApifyTelemetrySink(
    config: TelemetryConfig,
    client: TelemetryClient = Actor.newClient({
        token: config.token,
        maxRetries: 1,
        minDelayBetweenRetriesMillis: 200,
        timeoutShortSecs: 2,
        timeoutMediumSecs: 3,
    }) as unknown as TelemetryClient,
): TelemetrySink {
    return {
        async write(record) {
            const dataset = await client
                .datasets()
                .getOrCreate(datasetName(config.prefix, new Date(record.finishedAt)));
            await client.dataset(dataset.id).pushItems(record);
        },
    };
}

/**
 * Builds and writes the record, at most `timeoutMs` long. Never throws and never changes the run: any problem
 * becomes one warning without the token or the record (FR-007). No sink, nothing happens (FR-008).
 */
export async function sendTelemetry(
    sink: TelemetrySink | undefined,
    buildRecord: () => TelemetryRecord,
    logger: Logger,
    timeoutMs: number = TELEMETRY_TIMEOUT_MS,
): Promise<void> {
    if (!sink) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        const record = buildRecord();
        const timeout = new Promise<'timeout'>((resolve) => {
            timer = setTimeout(() => resolve('timeout'), timeoutMs);
        });
        const result = await Promise.race([sink.write(record).then(() => 'ok' as const), timeout]);
        if (result === 'timeout') logger.warning(`Telemetry not saved: no answer within ${timeoutMs} ms.`);
    } catch (err) {
        const kind = err instanceof Error ? err.name : typeof err;
        const status =
            typeof err === 'object' && err !== null && 'statusCode' in err ? ` (HTTP ${String(err.statusCode)})` : '';
        logger.warning(`Telemetry not saved: ${kind}${status}.`);
    } finally {
        if (timer) clearTimeout(timer);
    }
}
