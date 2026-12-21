import { describe, expect, it } from 'vitest';
import { selection } from '../compose/fake-llm.js';
import { GOOD_LAYOUT } from '../compose/layouts.js';
import { milanoRows, newYorkRows } from '../data/helpers.js';
import { actorDeps, FakeOutputStore } from '../output/fakes.js';
import { runWithTelemetry } from './helpers.js';

const DATASET_ID = 'dataset-id-K7xQ9';
const LLM_REASON = 'REASON-WRITTEN-BY-THE-LLM';

/** Scraped strings of a fixture that must never reach the record. */
function placeStrings(rows: Array<Record<string, unknown>>): string[] {
    const keys = ['title', 'address', 'street', 'website', 'phone', 'phoneUnformatted', 'placeId', 'url'];
    return rows.flatMap((r) =>
        keys.map((k) => r[k]).filter((v): v is string => typeof v === 'string' && v.length >= 8),
    );
}

describe('no forbidden data in the telemetry record (spec 013 FR-004, SC-003)', () => {
    it.each([
        ['milano', milanoRows],
        ['new york', newYorkRows],
    ] as const)('%s: no ids, links, place data, LLM text or secrets', async (_name, rowsOf) => {
        const rows = rowsOf();
        const llm = [
            selection([{ module: 'leads', params: {} }], 'en', [{ part: 'with parking', reason: LLM_REASON }]),
            GOOD_LAYOUT,
        ];
        const { deps } = actorDeps({ llm, datasets: { [DATASET_ID]: rows } });
        const { record } = await runWithTelemetry(
            { datasetId: DATASET_ID, question: 'places without a website with parking' },
            deps,
            { APIFY_USER_ID: 'user-secret-id', ACTOR_RUN_ID: 'run-secret-id', REPORT_TELEMETRY_TOKEN: 'tok-secret' },
            'operator',
        );
        expect(record.outcome).toBe('delivered');
        const json = JSON.stringify(record);
        for (const forbidden of [
            DATASET_ID,
            'run1',
            'user-secret-id',
            'run-secret-id',
            'tok-secret',
            'key-value-stores',
            'api.apify.com',
            'signature',
            LLM_REASON,
            'Farmacie senza sito web',
            'farmacie da contattare',
        ]) {
            expect(json).not.toContain(forbidden);
        }
        for (const value of placeStrings(rows)) expect(json).not.toContain(value);
    });

    it('a failed run keeps no error message', async () => {
        const output = new FakeOutputStore();
        output.failOn = 'places.json';
        const { deps } = actorDeps({ output, datasets: { [DATASET_ID]: newYorkRows() } });
        const { record, outcome } = await runWithTelemetry({ datasetId: DATASET_ID }, deps);
        expect(outcome?.status).toBe('failed');
        const json = JSON.stringify(record);
        expect(json).not.toContain('simulated failure');
        expect(json).not.toContain(DATASET_ID);
    });
});
