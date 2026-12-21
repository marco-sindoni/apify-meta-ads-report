import { describe, expect, it } from 'vitest';
import { QUESTIONS } from '../../scripts/compose-eval.js';
import {
    choiceStats,
    composeSecs,
    corpusEntries,
    corpusFileName,
    isFirstTryLayout,
    isLlmLayout,
    layoutCounts,
    EXPECTED_CHECKS,
    logData,
    passThreshold,
    resultsMarkdown,
    type RealRunOutcome,
    type SummaryView,
} from '../../scripts/real-runs.js';

const LOG = [
    '2026-12-20T10:00:00.000Z ACTOR: Pulling container image of build abc from registry.',
    '2026-12-20T10:00:05.000Z INFO  Data acquired {"mode":"search","scraperRunId":"run42","datasetId":"d1","rowsReceived":20}',
    '2026-12-20T10:00:09.000Z INFO  Composition summary {"runs":[{"runId":"leads","module":"leads","source":"llm"}],"refusedRuns":[],"origin":{"selection":"llm","layout":"llm"},"notes":[],"calls":2,"inputTokens":5400,"outputTokens":700,"cost":0.0016}',
].join('\n');

const summary = (modules: SummaryView['modules'], notes: string[] = [], layout = 'llm'): SummaryView => ({
    modules,
    layout,
    notes: notes.map((code) => ({ code })),
});
const leads = (params: Record<string, unknown>) => ({ runId: 'leads', module: 'leads', params });

describe('real runs script helpers (T039)', () => {
    it('counts the choice calls answered by the primary model and reads the compose time (spec 011)', () => {
        const log = [
            '2026-12-20T10:00:06.000Z INFO  LLM call {"step":"select","attempt":1,"model":"anthropic/claude-haiku-5.5","outcome":"accepted"}',
            '2026-12-20T10:00:07.000Z INFO  LLM call {"step":"params","module":"leads","attempt":1,"model":"deepseek/deepseek-v4.1-flash","outcome":"accepted","primaryError":"http: HTTP 400"}',
            '2026-12-20T10:00:07.000Z INFO  LLM call {"step":"params","module":"explore","attempt":1,"model":"","outcome":"skipped-too-large"}',
            '2026-12-20T10:00:08.000Z INFO  LLM call {"step":"layout","attempt":1,"model":"anthropic/claude-haiku-5.5","outcome":"accepted"}',
            '2026-12-20T10:00:09.000Z INFO  Run output saved: report 1 bytes, places.json 2 bytes, summary 3 bytes. {"events":{},"timingsMs":{"compose":6240}}',
        ].join('\n');
        expect(choiceStats(log)).toEqual({ calls: 2, byPrimary: 1 });
        expect(composeSecs(log)).toBe(6.2);
        expect(composeSecs('')).toBe(0);
    });

    it('reads the JSON data of a log line by message', () => {
        expect(logData(LOG, 'Composition summary')).toMatchObject({
            calls: 2,
            cost: 0.0016,
            origin: { layout: 'llm' },
        });
        expect(logData(LOG, 'Data acquired')?.scraperRunId).toBe('run42');
        expect(logData(LOG, 'Missing line')).toBeUndefined();
    });

    it('has one check per question of the spec 004 test', () => {
        expect(EXPECTED_CHECKS).toHaveLength(QUESTIONS.length);
    });

    it('recognizes the expected choices', () => {
        expect(EXPECTED_CHECKS[0]?.(summary([leads({ categories: ['Farmacia'], gaps: ['noWebsite'] })]), 'llm')).toBe(
            true,
        );
        expect(EXPECTED_CHECKS[0]?.(summary([leads({ categories: [], gaps: ['noWebsite'] })]), 'llm')).toBe(false);
        expect(EXPECTED_CHECKS[3]?.(summary([leads({ topK: 5, minReviews: 100 })]), 'llm')).toBe(true);
        expect(EXPECTED_CHECKS[4]?.(summary([leads({})], ['category-not-found']), 'llm')).toBe(true);
        expect(EXPECTED_CHECKS[5]?.(summary([leads({})]), 'default')).toBe(true);
        expect(EXPECTED_CHECKS[9]?.(summary([leads({}), { ...leads({}), runId: 'leads2' }]), 'llm')).toBe(true);
        expect(EXPECTED_CHECKS[11]?.(summary([leads({})]), 'llm')).toBe(true);
        const density = (params: Record<string, unknown>) => ({ runId: 'density', module: 'density', params });
        expect(EXPECTED_CHECKS[10]?.(summary([density({})]), 'llm')).toBe(true);
        expect(EXPECTED_CHECKS[10]?.(summary([leads({})], ['question-not-covered']), 'llm')).toBe(false);
        expect(EXPECTED_CHECKS[11]?.(summary([leads({}), density({})]), 'default')).toBe(true);
        expect(EXPECTED_CHECKS[12]?.(summary([density({ categories: ['Farmacia'] })]), 'llm')).toBe(true);
        expect(EXPECTED_CHECKS[12]?.(summary([leads({ categories: ['Farmacia'] })]), 'llm')).toBe(false);
        expect(EXPECTED_CHECKS[13]?.(summary([density({ categories: ['Steak house'] })]), 'llm')).toBe(true);
        const hours = (params: Record<string, unknown>) => ({ runId: 'hours', module: 'hours', params });
        expect(EXPECTED_CHECKS[11]?.(summary([leads({}), density({}), hours({})]), 'default')).toBe(true);
        expect(EXPECTED_CHECKS[14]?.(summary([hours({ categories: ['Farmacia'] })]), 'llm')).toBe(true);
        expect(EXPECTED_CHECKS[14]?.(summary([density({ categories: ['Farmacia'] })]), 'llm')).toBe(false);
        expect(EXPECTED_CHECKS[15]?.(summary([hours({ fromHour: 20 })]), 'llm')).toBe(true);
        expect(EXPECTED_CHECKS[15]?.(summary([hours({})]), 'llm')).toBe(false);
        // Spec 009: explore questions 17-20 and the new accepted answer of question 11.
        const explore = (params: Record<string, unknown>) => ({ runId: 'explore', module: 'explore', params });
        expect(EXPECTED_CHECKS[10]?.(summary([explore({ groupBy: 'neighborhood', order: 'asc' })]), 'llm')).toBe(true);
        expect(EXPECTED_CHECKS[10]?.(summary([explore({ groupBy: 'category' })]), 'llm')).toBe(false);
        expect(
            EXPECTED_CHECKS[16]?.(summary([explore({ categories: ['Farmacia'], groupBy: 'postalCode' })]), 'llm'),
        ).toBe(true);
        expect(EXPECTED_CHECKS[16]?.(summary([explore({ groupBy: 'postalCode' })]), 'llm')).toBe(false);
        expect(
            EXPECTED_CHECKS[17]?.(
                summary([explore({ groupBy: 'none', reviews: { atLeast: 1000 }, rating: { below: 4.5 } })]),
                'llm',
            ),
        ).toBe(true);
        expect(EXPECTED_CHECKS[18]?.(summary([leads({}), explore({ groupBy: 'postalCode' })]), 'llm')).toBe(true);
        expect(EXPECTED_CHECKS[18]?.(summary([leads({})]), 'llm')).toBe(false);
        expect(EXPECTED_CHECKS[19]?.(summary([leads({})]), 'llm')).toBe(true);
        expect(EXPECTED_CHECKS[19]?.(summary([leads({}), explore({})]), 'llm')).toBe(false);
        expect(EXPECTED_CHECKS[11]?.(summary([explore({})]), 'llm')).toBe(false);
    });

    it('writes the results table with the SC-005 verdict', () => {
        const row = (n: number, ok: boolean, layout = 'llm'): RealRunOutcome => ({
            label: `#${n}`,
            question: `q${n}`,
            expected: 'e',
            asExpected: ok,
            status: 'SUCCEEDED',
            modules: 'leads {}',
            layout,
            llmCalls: 2,
            inputTokens: 5000,
            outputTokens: 600,
            llmCostUsd: 0.002,
            runCostUsd: 0.01,
            scraperCostUsd: 0,
            durationSecs: 40,
            memMaxMb: 300,
            reportUrl: 'https://x',
        });
        const rows = [...Array.from({ length: 11 }, (_, i) => row(i + 1, true)), row(12, false, 'fallback')];
        const md = resultsMarkdown(rows, '2026-12-20');
        expect(md).toContain('Scelte attese: 11 su 12 (soglia 10) ✅');
        expect(md).toContain('Impaginazioni senza riserva: 11 su 12 (soglia 10) ✅');
        expect(md).toContain('Costo medio della composizione: 0.0020 $ per report (soglia 0,05 $) ✅');
        expect(md.split('\n').filter((l) => l.startsWith('| #'))).toHaveLength(12);
    });

    it('scales the SC-005 threshold to the questions run', () => {
        expect(passThreshold(12)).toBe(10);
        expect(passThreshold(14)).toBe(12);
        expect(passThreshold(3)).toBe(3);
    });
});

describe('layout diagnostics and outcomes of spec 012 (T013)', () => {
    it('names corpus files by question and attempt', () => {
        expect(corpusFileName(7, 2)).toBe('07-2.json');
        expect(corpusFileName(18, 1)).toBe('18-1.json');
    });

    it('builds corpus entries from the record and skips malformed items', () => {
        const context = { question: 'q', fixture: 'milano', language: 'it', runs: [leads({ topK: 5 })] };
        const record = [
            { attempt: 1, program: 'root = Stack([])', errors: [{ code: 'digits-in-text', message: 'm' }] },
            { attempt: 3, program: 'x', errors: [] },
            { attempt: 2, program: 42, errors: [] },
            'junk',
        ];
        expect(corpusEntries(record, context)).toEqual([
            { ...context, attempt: 1, program: 'root = Stack([])', errors: [{ code: 'digits-in-text', message: 'm' }] },
        ]);
        expect(corpusEntries(undefined, context)).toEqual([]);
    });

    it('counts the new layout outcomes as written by the LLM, first try only without correction', () => {
        for (const layout of ['llm', 'llm-repaired', 'llm-corrected', 'llm-corrected-repaired', 'llm-partial'])
            expect(isLlmLayout(layout)).toBe(true);
        expect(isLlmLayout('fallback')).toBe(false);
        expect(['llm', 'llm-repaired', 'llm-corrected', 'llm-partial'].map(isFirstTryLayout)).toEqual([
            true,
            true,
            false,
            false,
        ]);
        expect(layoutCounts([{ layout: 'llm' }, { layout: 'fallback' }, { layout: 'llm' }])).toBe('fallback 1, llm 2');
    });
});
