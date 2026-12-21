import { describe, expect, it } from 'vitest';
import {
    buildTelemetryRecord,
    createRunTrace,
    datasetName,
    TELEMETRY_RECORD_MAX_BYTES,
    TelemetryRecordSchema,
} from '../../src/telemetry/index.js';

describe('telemetry record (spec 013 data-model.md)', () => {
    it('names the dataset by UTC month', () => {
        expect(datasetName('gmaps-report-telemetry', new Date('2027-01-31T23:30:00Z'))).toBe(
            'gmaps-report-telemetry-2027-01',
        );
        expect(datasetName('p', new Date('2026-12-31T23:59:59Z'))).toBe('p-2026-12');
        expect(datasetName('p', new Date('2027-02-01T00:00:00Z'))).toBe('p-2027-02');
    });

    it('a run that ends without a known outcome is recorded as incomplete', () => {
        const trace = createRunTrace(0);
        trace.enter('compose');
        const record = buildTelemetryRecord(trace, { env: {}, now: new Date(1000) });
        expect(record).toMatchObject({
            outcome: 'failed',
            stage: 'compose',
            code: 'incomplete',
            actorVersion: 'local',
        });
    });

    it('cuts a record over the size cap and keeps it valid', () => {
        const trace = createRunTrace(0);
        trace.input = { maxPlaces: 50, datasetId: 'd', question: 'q' } as never;
        trace.composition = {
            language: 'en',
            runs: [{ runId: 'explore', module: 'explore', params: { big: 'x'.repeat(400).repeat(1) }, source: 'llm' }],
            refusedRuns: [],
            store: undefined as never,
            origin: { selection: 'llm', layout: 'llm' },
            notes: [],
            usage: {
                calls: Array.from({ length: 200 }, () => ({
                    step: 'layout' as const,
                    attempt: 1 as const,
                    model: 'anthropic/claude-haiku-4.5',
                    inputTokens: 8000,
                    outputTokens: 900,
                    cost: 0.001,
                    costEstimated: false,
                    durationMs: 3000,
                    outcome: 'accepted' as const,
                })),
                totalInputTokens: 1,
                totalOutputTokens: 1,
                totalCost: 0.2,
                costEstimated: false,
            },
        };
        trace.enter('done');
        const record = buildTelemetryRecord(trace, { env: {}, now: new Date(1000) });
        expect(record.truncated).toBe(true);
        expect(Buffer.byteLength(JSON.stringify(record))).toBeLessThanOrEqual(TELEMETRY_RECORD_MAX_BYTES);
        expect(record.llm.totalCost).toBe(0.2);
    });

    it('rejects a field that is not in the schema', () => {
        const trace = createRunTrace(0);
        trace.enter('done');
        const record = buildTelemetryRecord(trace, { env: {}, now: new Date(1000) });
        expect(TelemetryRecordSchema.safeParse({ ...record, runId: 'abc' }).success).toBe(false);
    });

    it('keeps only a safe class name of an unexpected error', () => {
        const trace = createRunTrace(0);
        trace.enter('render');
        const odd = new Error('x');
        odd.name = 'name with spaces and pizza@example.com';
        const record = buildTelemetryRecord(trace, { env: {}, now: new Date(1000), error: odd });
        expect(record).toMatchObject({ code: 'unexpected-error', errorName: 'Error', stage: 'render' });
    });
});
