import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { runPipeline, type PipelineLogger } from '../../src/pipeline.js';
import { createFakeGateway } from '../acquire/fake-gateway.js';
import { curiousRows } from '../data/helpers.js';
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
    it('composes the report from a question with the LLM simulated', async () => {
        const gateway = createFakeGateway({ datasets: { ads: curiousRows() } });
        const llm = new FakeLlm([
            selection([{ module: 'longevity', params: { advertisers: ['gymshark'] } }]),
            GOOD_LAYOUT_EN,
        ]);
        const { logger, lines } = recordingLogger();
        const outcome = await runPipeline(
            { datasetId: 'ads', question: 'longest-running Gymshark ads' },
            {
                gateway,
                llm,
                logger,
            },
        );
        expect(outcome.status).toBe('rendered');
        if (outcome.status !== 'rendered') return;
        expect(outcome.composition.origin).toEqual({ selection: 'llm', layout: 'llm' });
        expect(outcome.composition.runs[0]?.params).toMatchObject({ advertisers: ['Gymshark'] });
        expect(llm.steps()).toEqual(['select', 'params', 'layout']);
        expect(lines).toContain('info Composition summary');
        expect(gateway.calls.runScraper).toEqual([]);
        // Stage 7 (spec 005): rendered.
        expect(outcome.report.html.startsWith('<!DOCTYPE html>')).toBe(true);
        expect(outcome.report.locale.texts).toBe('en');
        expect(outcome.report.html).toContain('Dataset: ads');
        expect(lines.some((l) => /^info Report rendered: \d+ bytes, layout llm, language en/.test(l))).toBe(true);
    });

    it('rejects a 501-character question before any acquisition or LLM call', async () => {
        const gateway = createFakeGateway({ datasets: { ads: curiousRows() } });
        const llm = new FakeLlm([]);
        const outcome = await runPipeline(
            { datasetId: 'ads', question: 'x'.repeat(501) },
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
