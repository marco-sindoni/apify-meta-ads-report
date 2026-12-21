import { describe, expect, it } from 'vitest';
import type { LlmClient } from '../../src/compose/index.js';
import { createFakeGateway, type FakeGatewayOptions } from '../acquire/fake-gateway.js';
import { selection } from '../compose/fake-llm.js';
import { BAD_LAYOUT, GOOD_LAYOUT } from '../compose/layouts.js';
import { milanoRows } from '../data/helpers.js';
import { actorDeps, FakeCharger, FakeOutputStore } from '../output/fakes.js';
import { runWithTelemetry } from './helpers.js';

const search = { searchTerms: ['pizza'], location: 'Bergamo, Italy', maxPlaces: 20 };

describe('telemetry record for every way a run ends (spec 013 US2, SC-002)', () => {
    it('invalid input: rejected at input, the typed question kept', async () => {
        const { deps } = actorDeps();
        const { record } = await runWithTelemetry({ question: 'farmacie aperte la notte' }, deps);
        expect(record).toMatchObject({ outcome: 'rejected', stage: 'input', code: 'input-invalid' });
        expect(record.question).toBe('farmacie aperte la notte');
        expect(record.source).toBeNull();
    });

    it('spending limit too low: rejected before acquisition', async () => {
        const charger = new FakeCharger(true, { report: 0.05, 'place-analyzed': 0.05 }, 0.1);
        const { deps } = actorDeps({ charger });
        const { record } = await runWithTelemetry(search, deps);
        expect(record).toMatchObject({ outcome: 'rejected', stage: 'spending-limit', code: 'spending-limit' });
        expect(record.source).toEqual({ mode: 'search', searchTerms: ['pizza'], location: 'Bergamo, Italy' });
    });

    it.each([
        [{ scraperRows: [] }, 'rejected', 'no-results'],
        [{ scraperStatus: 'FAILED', scraperRows: [] }, 'failed', 'scraper-failed'],
        [{ scraperStartError: new Error('boom') }, 'failed', 'scraper-start-failed'],
    ] as [FakeGatewayOptions, string, string][])('acquisition %#: %s with code %s', async (options, outcome, code) => {
        const { deps } = actorDeps();
        deps.gateway = createFakeGateway(options);
        const { record } = await runWithTelemetry(search, deps);
        expect(record).toMatchObject({ outcome, stage: 'acquire', code });
    });

    it('dataset not found: rejected, and no dataset ID in the record', async () => {
        const { deps } = actorDeps();
        const { record } = await runWithTelemetry({ datasetId: 'secret-dataset-id' }, deps);
        expect(record).toMatchObject({ outcome: 'rejected', stage: 'acquire', code: 'dataset-not-found' });
        expect(record.source).toEqual({ mode: 'dataset' });
        expect(JSON.stringify(record)).not.toContain('secret-dataset-id');
    });

    it('data rejected by validation: rejected with the reason of spec 001', async () => {
        const rows = Array.from({ length: 30 }, (_, i) => ({ foo: i, bar: 'x' }));
        const { deps } = actorDeps({ datasets: { bad: rows } });
        const { record } = await runWithTelemetry({ datasetId: 'bad' }, deps);
        expect(record).toMatchObject({ outcome: 'rejected', stage: 'validate', code: 'not-google-maps' });
        expect(record.places?.analyzed).toBeNull();
    });

    it('saving the output fails: failed at deliver, nothing charged', async () => {
        const output = new FakeOutputStore();
        output.failOn = 'report.html';
        const { deps } = actorDeps({ output });
        const { record } = await runWithTelemetry({ datasetId: 'ny' }, deps);
        expect(record).toMatchObject({ outcome: 'failed', stage: 'deliver', code: 'deliver-failed', charged: {} });
    });

    it('unexpected exception during composition: failed at compose, class name only', async () => {
        const { deps } = actorDeps();
        const broken: LlmClient = {
            complete: () => {
                throw new TypeError('secret detail about pizza places');
            },
        };
        deps.llm = broken;
        const { record, error } = await runWithTelemetry({ datasetId: 'ny', question: 'pizza?' }, deps);
        expect(error).toBeInstanceOf(TypeError);
        expect(record).toMatchObject({
            outcome: 'failed',
            stage: 'compose',
            code: 'unexpected-error',
            errorName: 'TypeError',
        });
        expect(JSON.stringify(record)).not.toContain('secret detail');
    });

    it('unexpected exception during rendering: failed at render', async () => {
        const { deps } = actorDeps();
        deps.map = new Proxy({} as NonNullable<typeof deps.map>, {
            get: () => {
                throw new RangeError('broken map');
            },
        });
        const { record, error } = await runWithTelemetry({ datasetId: 'ny' }, deps);
        expect(error).toBeInstanceOf(RangeError);
        expect(record).toMatchObject({ outcome: 'failed', stage: 'render', code: 'unexpected-error' });
    });
});

describe('telemetry record of a delivered run (spec 013 US1)', () => {
    it('search run with a question: question, source, places, modules, layout, LLM and charges', async () => {
        const llm = [
            selection([{ module: 'leads', params: { minReviews: 5 } }], 'it', [
                { part: 'con parcheggio', reason: 'no parking data' },
            ]),
            GOOD_LAYOUT,
        ];
        const { deps } = actorDeps({ llm });
        deps.gateway = createFakeGateway({ scraperRows: milanoRows() });
        const { record } = await runWithTelemetry(
            {
                ...search,
                searchTerms: ['farmacia'],
                location: 'Milano',
                question: 'farmacie senza sito con parcheggio',
            },
            deps,
            { APIFY_USER_ID: 'u1', ACTOR_BUILD_NUMBER: '0.1.42' },
            'u1',
        );
        expect(record).toMatchObject({
            formatVersion: 1,
            actorVersion: '0.1.42',
            outcome: 'delivered',
            stage: 'done',
            code: null,
            operatorRun: true,
            question: 'farmacie senza sito con parcheggio',
            language: 'it',
            source: { mode: 'search', searchTerms: ['farmacia'], location: 'Milano' },
            selection: 'llm',
            layout: 'llm',
            uncoveredParts: ['con parcheggio'],
            layoutRejections: [],
            durationMs: 30_000,
        });
        expect(record.modules).toEqual([
            expect.objectContaining({
                module: 'leads',
                source: 'llm',
                params: expect.objectContaining({ minReviews: 5 }),
            }),
        ]);
        expect(record.places?.requested).toBe(20);
        expect(record.places?.analyzed).toBeGreaterThan(0);
        expect(record.llm.calls.map((c) => c.step)).toEqual(['select', 'params', 'layout']);
        expect(record.charged.report).toBe(1);
        expect(record.charged['place-analyzed']).toBe(record.places?.analyzed);
        expect(Object.keys(record.timingsMs)).toEqual(
            expect.arrayContaining(['input', 'acquire', 'validate', 'compose', 'render', 'deliver']),
        );
        expect(record.notes).toContain('question-not-covered');
    });

    it('dataset run without a question: no question, dataset mode only, not an operator run', async () => {
        const { deps } = actorDeps();
        const { record } = await runWithTelemetry({ datasetId: 'ny' }, deps, { APIFY_USER_ID: 'customer' }, 'u1');
        expect(record).toMatchObject({
            outcome: 'delivered',
            question: null,
            source: { mode: 'dataset' },
            operatorRun: false,
        });
        expect(record.selection).toBe('default');
    });

    it('layout rejected twice: standard layout with the codes of both attempts', async () => {
        const llm = [selection([{ module: 'leads', params: {} }]), BAD_LAYOUT, BAD_LAYOUT];
        const { deps } = actorDeps({ llm });
        const { record } = await runWithTelemetry({ datasetId: 'ny', question: 'who should I call?' }, deps);
        expect(record.layout).toBe('fallback');
        expect(record.layoutRejections.map((r) => r.attempt)).toEqual([1, 2]);
        expect(record.layoutRejections[0]?.codes.length).toBeGreaterThan(0);
    });

    it('layout corrected: llm-corrected with the codes of the first attempt', async () => {
        const llm = [selection([{ module: 'leads', params: {} }]), BAD_LAYOUT, GOOD_LAYOUT];
        const { deps } = actorDeps({ llm });
        const { record } = await runWithTelemetry({ datasetId: 'ny', question: 'who should I call?' }, deps);
        expect(record.layout).toMatch(/^llm-corrected/);
        expect(record.layoutRejections[0]?.attempt).toBe(1);
    });
});

describe('telemetry never changes the run (spec 013 US3, SC-004)', () => {
    it('same outputs and charges with and without the trace, and with a failing sink', async () => {
        const { runActor } = await import('../../src/pipeline.js');
        const { sendTelemetry } = await import('../../src/telemetry/index.js');
        const plain = actorDeps();
        await runActor({ datasetId: 'milano' }, plain.deps);
        const traced = actorDeps();
        const { record } = await runWithTelemetry({ datasetId: 'milano' }, traced.deps);
        await sendTelemetry(
            {
                write: async () => {
                    throw new Error('down');
                },
            },
            () => record,
            traced.deps.logger,
        );
        const strip = (html: string | undefined) => html?.replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/g, 'T');
        expect(strip(traced.output.records.get('report.html')?.value)).toBe(
            strip(plain.output.records.get('report.html')?.value),
        );
        expect(strip(traced.output.records.get('places.json')?.value)).toBe(
            strip(plain.output.records.get('places.json')?.value),
        );
        expect(traced.charger.charges.map(({ event, charged }) => ({ event, charged }))).toEqual(
            plain.charger.charges.map(({ event, charged }) => ({ event, charged })),
        );
        expect(traced.lines.filter((l) => l.startsWith('warning'))).toEqual(['warning Telemetry not saved: Error.']);
    });
});
