import { describe, expect, it } from 'vitest';
import type { LlmClient } from '../../src/compose/index.js';
import { createFakeGateway, type FakeGatewayOptions } from '../acquire/fake-gateway.js';
import { selection } from '../compose/fake-llm.js';
import { BAD_LAYOUT, GOOD_LAYOUT } from '../compose/layouts.js';
import { curiousRows, mapsRows } from '../data/helpers.js';
import { actorDeps, FakeCharger, FakeOutputStore } from '../output/fakes.js';
import { runWithTelemetry } from './helpers.js';

const search = { keyword: 'materasso', country: 'IT', maxAds: 20 };

describe('telemetry record for every way a run ends (spec 013 US2, SC-002)', () => {
    it('invalid input: rejected at input, the typed question kept', async () => {
        const { deps } = actorDeps();
        const { record } = await runWithTelemetry({ question: 'annunci dei miei concorrenti' }, deps);
        expect(record).toMatchObject({ outcome: 'rejected', stage: 'input', code: 'input-invalid' });
        expect(record.question).toBe('annunci dei miei concorrenti');
        expect(record.source).toBeNull();
    });

    it('spending limit too low: rejected before acquisition', async () => {
        const charger = new FakeCharger(true, { report: 0.05, 'ad-analyzed': 0.05 }, 0.1);
        const { deps } = actorDeps({ charger });
        const { record } = await runWithTelemetry(search, deps);
        expect(record).toMatchObject({ outcome: 'rejected', stage: 'spending-limit', code: 'spending-limit' });
        expect(record.source).toEqual({ mode: 'keyword', keyword: 'materasso', country: 'IT' });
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
        const { deps } = actorDeps({ datasets: { bad: mapsRows(30) } });
        const { record } = await runWithTelemetry({ datasetId: 'bad' }, deps);
        expect(record).toMatchObject({ outcome: 'rejected', stage: 'validate', code: 'not-meta-ads' });
        expect(record.ads?.analyzed).toBeNull();
    });

    it('saving the output fails: failed at deliver, nothing charged', async () => {
        const output = new FakeOutputStore();
        output.failOn = 'report.html';
        const { deps } = actorDeps({ output });
        const { record } = await runWithTelemetry({ datasetId: 'curious' }, deps);
        expect(record).toMatchObject({ outcome: 'failed', stage: 'deliver', code: 'deliver-failed', charged: {} });
    });

    it('unexpected exception during composition: failed at compose, class name only', async () => {
        const { deps } = actorDeps();
        const broken: LlmClient = {
            complete: () => {
                throw new TypeError('secret detail about a competitor');
            },
        };
        deps.llm = broken;
        const { record, error } = await runWithTelemetry(
            { datasetId: 'curious', question: 'who runs video ads?' },
            deps,
        );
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
        const info = deps.logger.info;
        // The first line after rendering starts, from inside the render stage.
        deps.logger = {
            ...deps.logger,
            info: (m, d) => {
                if (m.startsWith('Report rendered')) throw new RangeError('broken page');
                info(m, d);
            },
        };
        const { record, error } = await runWithTelemetry({ datasetId: 'curious' }, deps);
        expect(error).toBeInstanceOf(RangeError);
        expect(record).toMatchObject({ outcome: 'failed', stage: 'render', code: 'unexpected-error' });
    });
});

describe('telemetry record of a delivered run (spec 013 US1)', () => {
    it('search run with a question: question, source, ads, modules, layout, LLM and charges', async () => {
        const llm = [
            selection(
                [{ module: 'longevity', params: { minDays: 5 } }],
                [{ part: 'quanto spendono', reason: 'nessun dato' }],
            ),
            GOOD_LAYOUT,
        ];
        const { deps } = actorDeps({ llm });
        deps.gateway = createFakeGateway({ scraperRows: curiousRows().slice(61) });
        const { record } = await runWithTelemetry(
            {
                ...search,
                reportLanguage: 'it',
                question: 'annunci più longevi e quanto spendono',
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
            question: 'annunci più longevi e quanto spendono',
            language: 'it',
            source: { mode: 'keyword', keyword: 'materasso', country: 'IT' },
            selection: 'llm',
            layout: 'llm',
            uncoveredParts: ['quanto spendono'],
            layoutRejections: [],
            durationMs: 30_000,
        });
        expect(record.modules).toEqual([
            expect.objectContaining({
                module: 'longevity',
                source: 'llm',
                params: expect.objectContaining({ minDays: 5 }),
            }),
        ]);
        expect(record.ads?.requested).toBe(20);
        expect(record.ads?.analyzed).toBeGreaterThan(0);
        expect(record.llm.calls.map((c) => c.step)).toEqual(['select', 'params', 'layout']);
        expect(record.charged.report).toBe(1);
        expect(record.charged['ad-analyzed']).toBe(record.ads?.analyzed);
        expect(Object.keys(record.timingsMs)).toEqual(
            expect.arrayContaining(['input', 'acquire', 'validate', 'compose', 'render', 'deliver']),
        );
        expect(record.notes).toContain('question-not-covered');
    });

    it('dataset run without a question: no question, dataset mode only, not an operator run', async () => {
        const { deps } = actorDeps();
        const { record } = await runWithTelemetry({ datasetId: 'curious' }, deps, { APIFY_USER_ID: 'customer' }, 'u1');
        expect(record).toMatchObject({
            outcome: 'delivered',
            question: null,
            source: { mode: 'dataset' },
            operatorRun: false,
        });
        expect(record.selection).toBe('default');
    });

    it('layout rejected twice: standard layout with the codes of both attempts', async () => {
        const llm = [selection([{ module: 'longevity', params: {} }]), BAD_LAYOUT, BAD_LAYOUT];
        const { deps } = actorDeps({ llm });
        const { record } = await runWithTelemetry({ datasetId: 'curious', question: 'which ads keep running?' }, deps);
        expect(record.layout).toBe('fallback');
        expect(record.layoutRejections.map((r) => r.attempt)).toEqual([1, 2]);
        expect(record.layoutRejections[0]?.codes.length).toBeGreaterThan(0);
    });

    it('layout corrected: llm-corrected with the codes of the first attempt', async () => {
        const llm = [selection([{ module: 'longevity', params: {} }]), BAD_LAYOUT, GOOD_LAYOUT];
        const { deps } = actorDeps({ llm });
        const { record } = await runWithTelemetry({ datasetId: 'curious', question: 'which ads keep running?' }, deps);
        expect(record.layout).toMatch(/^llm-corrected/);
        expect(record.layoutRejections[0]?.attempt).toBe(1);
    });
});

describe('telemetry never changes the run (spec 013 US3, SC-004)', () => {
    it('same outputs and charges with and without the trace, and with a failing sink', async () => {
        const { runActor } = await import('../../src/pipeline.js');
        const { sendTelemetry } = await import('../../src/telemetry/index.js');
        const plain = actorDeps();
        await runActor({ datasetId: 'curious' }, plain.deps);
        const traced = actorDeps();
        const { record } = await runWithTelemetry({ datasetId: 'curious' }, traced.deps);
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
        expect(strip(traced.output.records.get('ads.json')?.value)).toBe(
            strip(plain.output.records.get('ads.json')?.value),
        );
        expect(traced.charger.charges.map(({ event, charged }) => ({ event, charged }))).toEqual(
            plain.charger.charges.map(({ event, charged }) => ({ event, charged })),
        );
        expect(traced.lines.filter((l) => l.startsWith('warning'))).toEqual(['warning Telemetry not saved: Error.']);
    });
});
