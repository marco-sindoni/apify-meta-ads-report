import { describe, expect, it } from 'vitest';
import { selection } from '../compose/fake-llm.js';
import { GOOD_LAYOUT } from '../compose/layouts.js';
import { curiousRows, officialRows } from '../data/helpers.js';
import { actorDeps, FakeOutputStore } from '../output/fakes.js';
import { runWithTelemetry } from './helpers.js';

const DATASET_ID = 'dataset-id-K7xQ9';
const LLM_REASON = 'REASON-WRITTEN-BY-THE-LLM';

/** Scraped strings of a fixture that must never reach the record. */
function adStrings(rows: Array<Record<string, unknown>>): string[] {
    const text = (v: unknown): string[] => (typeof v === 'string' && v.length >= 8 ? [v] : []);
    return rows.flatMap((r) => {
        const snapshot = (r.snapshot ?? {}) as Record<string, unknown>;
        return [
            ...['ad_archive_id', 'adArchiveID', 'page_name', 'pageName', 'page_id', 'ad_library_url'].flatMap((k) =>
                text(r[k]),
            ),
            ...['title', 'link_url', 'linkUrl', 'caption', 'page_name', 'pageName'].flatMap((k) => text(snapshot[k])),
        ];
    });
}

describe('no forbidden data in the telemetry record (spec 013 FR-004, SC-003)', () => {
    it.each([
        ['curious_coder', curiousRows],
        ['official', officialRows],
    ] as const)('%s: no ids, links, ad data, LLM text or secrets', async (_name, rowsOf) => {
        const rows = rowsOf();
        const llm = [
            selection([{ module: 'longevity', params: {} }], [{ part: 'how much they spend', reason: LLM_REASON }]),
            GOOD_LAYOUT,
        ];
        const { deps } = actorDeps({ llm, datasets: { [DATASET_ID]: rows } });
        const { record } = await runWithTelemetry(
            { datasetId: DATASET_ID, question: 'longest running ads and how much they spend' },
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
            'Ads that keep running',
        ]) {
            expect(json).not.toContain(forbidden);
        }
        for (const value of adStrings(rows)) expect(json).not.toContain(value);
    });

    it('a failed run keeps no error message', async () => {
        const output = new FakeOutputStore();
        output.failOn = 'ads.json';
        const { deps } = actorDeps({ output, datasets: { [DATASET_ID]: curiousRows() } });
        const { record, outcome } = await runWithTelemetry({ datasetId: DATASET_ID }, deps);
        expect(outcome?.status).toBe('failed');
        const json = JSON.stringify(record);
        expect(json).not.toContain('simulated failure');
        expect(json).not.toContain(DATASET_ID);
    });
});
