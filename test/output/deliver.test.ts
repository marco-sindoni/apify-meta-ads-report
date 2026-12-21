import { describe, expect, it } from 'vitest';
import { renderReport } from '../../src/render/index.js';
import { runActor, runPipeline } from '../../src/pipeline.js';
import { actorDeps, FakeOutputStore } from './fakes.js';

describe('stage 8: saving the report (US1, FR-001, FR-006)', () => {
    it('saves report.html first, byte-identical to the rendered page, then places.json, then the summary', async () => {
        const { deps, output } = actorDeps();
        const rendered = await runPipeline({ datasetId: 'ny' }, actorDeps().deps);
        const outcome = await runActor({ datasetId: 'ny' }, deps);
        expect(outcome.status).toBe('delivered');
        expect(output.ops().filter((o) => o !== 'publicUrl:report.html' && o !== 'publicUrl:places.json')).toEqual([
            'saveRecord:report.html',
            'saveRecord:places.json',
            'pushSummary',
            'setStatus',
        ]);
        const report = output.records.get('report.html');
        expect(report?.contentType).toBe('text/html; charset=utf-8');
        expect(rendered.status).toBe('rendered');
        if (rendered.status !== 'rendered') return;
        expect(report?.value).toBe(rendered.report.html);
        expect(output.records.get('places.json')?.contentType).toBe('application/json; charset=utf-8');
    });

    it('is deterministic: the saved page equals renderReport of the same composition', async () => {
        const rendered = await runPipeline({ datasetId: 'milano' }, actorDeps().deps);
        if (rendered.status !== 'rendered') throw new Error('not rendered');
        const again = await renderReport(
            rendered.composition,
            {
                source: { kind: 'dataset', datasetId: 'milano' },
                placeCount: rendered.places.length,
                generatedAt: rendered.provenance.acquiredAt,
            },
            { catalog: rendered.catalog, logger: { info: () => {}, warning: () => {} } },
        );
        expect(again.html).toBe(rendered.report.html);
    });

    it.each(['report.html', 'places.json', 'summary'])('fails without going on when saving %s fails', async (key) => {
        const output = new FakeOutputStore();
        output.failOn = key;
        const { deps, charger } = actorDeps({ output });
        const outcome = await runActor({ datasetId: 'ny' }, deps);
        expect(outcome).toEqual({
            status: 'failed',
            reason: 'deliver',
            code: 'deliver-failed',
            message: expect.stringContaining(key === 'summary' ? 'summary' : key),
        });
        expect(charger.charges).toEqual([]);
        expect(output.ops()).not.toContain('setStatus');
        const failedAt = output.calls.findIndex((c) =>
            key === 'summary' ? c.op === 'pushSummary' : c.op === 'saveRecord' && c.key === key,
        );
        expect(failedAt).toBe(output.calls.length - 1);
    });
});

describe('links and status message (US1, FR-004, FR-006)', () => {
    it('sets a terminal status message with the places analyzed and the report link', async () => {
        const { deps, output } = actorDeps();
        const outcome = await runActor({ datasetId: 'ny' }, deps);
        if (outcome.status !== 'delivered') throw new Error('not delivered');
        const status = output.calls.find((c) => c.op === 'setStatus');
        expect(status).toEqual({
            op: 'setStatus',
            message: `Report ready: ${outcome.summary.placesAnalyzed} places analyzed. https://api.apify.com/v2/key-value-stores/store1/records/report.html`,
            terminal: true,
        });
    });

    it('uses the signed links of a private store in the summary and the status message', async () => {
        const output = new FakeOutputStore();
        output.signed = true;
        const { deps } = actorDeps({ output });
        const outcome = await runActor({ datasetId: 'ny' }, deps);
        if (outcome.status !== 'delivered') throw new Error('not delivered');
        expect(outcome.summary.reportUrl).toMatch(/report\.html\?signature=/);
        expect(outcome.summary.detailsUrl).toMatch(/places\.json\?signature=/);
        const status = output.calls.find((c) => c.op === 'setStatus');
        expect(status && 'message' in status ? status.message : '').toContain('?signature=sig-report.html');
    });
});
