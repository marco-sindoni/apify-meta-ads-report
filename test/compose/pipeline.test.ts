import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { runPipeline, type PipelineLogger } from '../../src/pipeline.js';
import { createFakeGateway } from '../acquire/fake-gateway.js';
import { newYorkRows } from '../data/helpers.js';
import { FakeLlm, selection } from './fake-llm.js';
import { GOOD_LAYOUT_EN } from './layouts.js';

const SRC = fileURLToPath(new URL('../../src/', import.meta.url));

function tsFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((f) => {
        const path = join(dir, f);
        return statSync(path).isDirectory() ? tsFiles(path) : f.endsWith('.ts') ? [path] : [];
    });
}

function recordingLogger() {
    const lines: string[] = [];
    const logger: PipelineLogger = {
        info: (m) => lines.push(`info ${m}`),
        warning: (m) => lines.push(`warning ${m}`),
        error: (m) => lines.push(`error ${m}`),
    };
    return { logger, lines };
}

describe('pipeline: input → acquire → validate → compose (spec 004 T044)', () => {
    it('composes the New York report from a question with the LLM simulated', async () => {
        const gateway = createFakeGateway({ datasets: { ny: newYorkRows() } });
        const llm = new FakeLlm([
            selection([{ module: 'leads', params: { categories: ['Pizza restaurant'] } }], 'en'),
            GOOD_LAYOUT_EN,
        ]);
        const { logger, lines } = recordingLogger();
        const outcome = await runPipeline(
            { datasetId: 'ny', question: 'pizza places without a website' },
            {
                gateway,
                llm,
                logger,
            },
        );
        expect(outcome.status).toBe('rendered');
        if (outcome.status !== 'rendered') return;
        expect(outcome.composition.origin).toEqual({ selection: 'llm', layout: 'llm' });
        expect(outcome.composition.runs[0]?.params).toMatchObject({ categories: ['Pizza restaurant'] });
        expect(llm.steps()).toEqual(['select', 'params', 'layout']);
        expect(lines).toContain('info Composition summary');
        expect(gateway.calls.runScraper).toEqual([]);
        // Stage 7 (spec 005): rendered with the map off, no download.
        expect(outcome.report.html.startsWith('<!DOCTYPE html>')).toBe(true);
        expect(outcome.report.locale.texts).toBe('en');
        expect(outcome.report.html).toContain('Dataset: ny');
        expect(lines.some((l) => /^info Report rendered: \d+ bytes, layout llm, language en, basemap /.test(l))).toBe(
            true,
        );
    });

    it('renders the map background when the map dependencies are given', async () => {
        const { fakeMapDeps } = await import('../render/map/fakes.js');
        const gateway = createFakeGateway({ datasets: { ny: newYorkRows() } });
        const map = fakeMapDeps();
        const { logger, lines } = recordingLogger();
        const outcome = await runPipeline(
            { datasetId: 'ny' },
            { gateway, llm: new FakeLlm([{ error: 'http' }]), logger, map },
        );
        expect(outcome.status).toBe('rendered');
        if (outcome.status !== 'rendered') return;
        expect(outcome.report.basemap).toEqual({ kind: 'tiles' });
        expect(map.requests.length).toBeGreaterThan(0);
        expect(lines.some((l) => /basemap tiles,/.test(l))).toBe(true);
    });

    it('rejects a 501-character question before any acquisition or LLM call', async () => {
        const gateway = createFakeGateway({ datasets: { ny: newYorkRows() } });
        const llm = new FakeLlm([]);
        const outcome = await runPipeline(
            { datasetId: 'ny', question: 'x'.repeat(501) },
            { gateway, llm, logger: recordingLogger().logger },
        );
        expect(outcome).toEqual({
            status: 'failed',
            reason: 'input',
            code: 'input-invalid',
            message: expect.stringContaining('at most 500 characters'),
        });
        expect(gateway.calls).toEqual({ runScraper: [], getScraperListing: 0, getDataset: [], listItems: [] });
        expect(llm.requests).toEqual([]);
    });

    it('never charges and never stores output before stage 8', () => {
        const files = [
            join(SRC, 'pipeline.ts'),
            join(SRC, 'main.ts'),
            ...tsFiles(join(SRC, 'compose')),
            ...tsFiles(join(SRC, 'render')),
        ];
        for (const file of files) {
            expect(readFileSync(file, 'utf8'), file).not.toMatch(
                /\.charge\s*\(|ChargingManager|pushData|setValue|openDataset|openKeyValueStore/,
            );
        }
    });
});

describe('pipeline with a zone question (spec 007, SC-005)', () => {
    it('composes the density report with a ZoneMap layout, without fallback', async () => {
        const gateway = createFakeGateway({ datasets: { ny: newYorkRows() } });
        const layout = `root = Stack([head, kpi, mapCard])
head = CardHeader("Where steak houses are")
kpi = Card([TextContent("Zones compared", "small"), TextContent("{{density.metrics.judgeableZones}}", "large-heavy")])
z = Query("get_report_data", {key: "density.ranking"}, [])
mapCard = Card([CardHeader("Underserved zones"), ZoneMap(z, "score", "Score by zone")])`;
        const llm = new FakeLlm([selection([{ module: 'density', params: { categories: ['Steak house'] } }]), layout]);
        const { logger } = recordingLogger();
        const outcome = await runPipeline(
            { datasetId: 'ny', question: 'In which areas are steak houses concentrated?' },
            { gateway, llm, logger },
        );
        if (outcome.status !== 'rendered') throw new Error(`not rendered: ${JSON.stringify(outcome)}`);
        expect(outcome.composition.origin).toEqual({ selection: 'llm', layout: 'llm' });
        expect(outcome.composition.runs.map((r) => r.module)).toEqual(['density']);
        expect(outcome.report.html).toContain('ZoneMap(z, \\"score\\", \\"Score by zone\\", \\"score\\")');
    });
});

describe('pipeline with an opening-hours question (spec 008, SC-005)', () => {
    it('composes the hours report with a WeekGrid layout and a time band placeholder, without fallback', async () => {
        const gateway = createFakeGateway({ datasets: { ny: newYorkRows() } });
        const layout = `root = Stack([head, top, weekCard, bandCard])
head = CardHeader("When restaurants close")
top = TextContent("Most uncovered: {{hours.metrics.topBand}}")
w = Query("get_report_data", {key: "hours.week"}, [])
b = Query("get_report_data", {key: "hours.bands"}, [])
weekCard = Card([CardHeader("The week"), WeekGrid(w, "offerShare", "Restaurants open")])
bandCard = Card([CardHeader("Uncovered bands"), Table([Col("Band", b.band), Col("Score", b.score)])])`;
        const llm = new FakeLlm([selection([{ module: 'hours', params: { fromHour: 20 } }]), layout]);
        const { logger } = recordingLogger();
        const outcome = await runPipeline(
            { datasetId: 'ny', question: 'When are restaurants closed late at night?' },
            { gateway, llm, logger },
        );
        if (outcome.status !== 'rendered') throw new Error(`not rendered: ${JSON.stringify(outcome)}`);
        expect(outcome.composition.origin).toEqual({ selection: 'llm', layout: 'llm' });
        expect(outcome.composition.runs.map((r) => r.module)).toEqual(['hours']);
        expect(outcome.report.html).toContain('WeekGrid(w, \\"offerShare\\", \\"Restaurants open\\", \\"percent\\")');
        expect(outcome.report.html).toContain('Most uncovered: Sun 10 PM–12 AM');
    });
});
