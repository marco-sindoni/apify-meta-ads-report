import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    buildTelemetryRecord,
    createApifyTelemetrySink,
    createRunTrace,
    sendTelemetry,
    type TelemetryRecord,
    type TelemetrySink,
} from '../../src/telemetry/index.js';
import type { TelemetryClient } from '../../src/telemetry/sink.js';
import { recordingLogger } from '../output/fakes.js';

function sampleRecord(): TelemetryRecord {
    const trace = createRunTrace(Date.parse('2027-03-10T08:00:00Z'));
    trace.enter('done');
    return buildTelemetryRecord(trace, { env: {}, now: new Date('2027-03-10T08:00:20Z') });
}

const config = { token: 'tok-secret', prefix: 'meta-ads-report-telemetry' };

afterEach(() => {
    vi.useRealTimers();
});

describe('sendTelemetry (spec 013 FR-007, FR-008)', () => {
    it('writes the record once', async () => {
        const written: TelemetryRecord[] = [];
        const { logger, lines } = recordingLogger();
        await sendTelemetry({ write: async (r) => void written.push(r) }, sampleRecord, logger);
        expect(written).toHaveLength(1);
        expect(lines).toEqual([]);
    });

    it('does nothing without a sink (telemetry off)', async () => {
        const build = vi.fn(sampleRecord);
        const { logger, lines } = recordingLogger();
        await sendTelemetry(undefined, build, logger);
        expect(build).not.toHaveBeenCalled();
        expect(lines).toEqual([]);
    });

    it('turns a failing write into one warning without the token or the record', async () => {
        const failing: TelemetrySink = {
            write: async () => {
                throw Object.assign(new Error('Unauthorized tok-secret'), { statusCode: 401 });
            },
        };
        const { logger, lines } = recordingLogger();
        await expect(sendTelemetry(failing, sampleRecord, logger)).resolves.toBeUndefined();
        expect(lines).toEqual(['warning Telemetry not saved: Error (HTTP 401).']);
    });

    it('gives up after the timeout when the write hangs', async () => {
        vi.useFakeTimers();
        const hanging: TelemetrySink = { write: () => new Promise(() => {}) };
        const { logger, lines } = recordingLogger();
        const done = sendTelemetry(hanging, sampleRecord, logger, 5000);
        await vi.advanceTimersByTimeAsync(5000);
        await done;
        expect(lines).toEqual(['warning Telemetry not saved: no answer within 5000 ms.']);
    });

    it('a record that cannot be built is a warning, not an exception', async () => {
        const { logger, lines } = recordingLogger();
        await sendTelemetry(
            { write: async () => {} },
            () => {
                throw new TypeError('bad');
            },
            logger,
        );
        expect(lines).toEqual(['warning Telemetry not saved: TypeError.']);
    });
});

describe('createApifyTelemetrySink (research R3, R6)', () => {
    it('opens the dataset of the month of the record and pushes the record', async () => {
        const calls: string[] = [];
        const client: TelemetryClient = {
            datasets: () => ({
                getOrCreate: async (name) => {
                    calls.push(`getOrCreate:${name}`);
                    return { id: 'ds1' };
                },
            }),
            dataset: (id) => ({
                pushItems: async (item) => {
                    calls.push(`push:${id}:${String(item.formatVersion)}`);
                },
            }),
        };
        await createApifyTelemetrySink(config, client).write(sampleRecord());
        expect(calls).toEqual(['getOrCreate:meta-ads-report-telemetry-2027-03', 'push:ds1:1']);
    });
});
