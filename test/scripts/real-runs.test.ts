import { describe, expect, it } from 'vitest';
import { QUESTIONS, type SummaryView } from '../../scripts/real-questions.js';
import { caseRows, logData, resultsMarkdown, type RealRunOutcome } from '../../scripts/real-runs.js';
import { curiousRows } from '../data/helpers.js';

const summary = (modules: [string, Record<string, unknown>][], notes: string[] = []): SummaryView => ({
    modules: modules.map(([module, params]) => ({ runId: module, module, params })),
    layout: 'llm',
    notes: notes.map((code) => ({ code })),
});

describe('real runs script', () => {
    it('reads the JSON data of a log line by message', () => {
        const log = '2026-12-21T10:00:09.000Z INFO  Composition summary {"calls":2,"cost":0.0016}\nother';
        expect(logData(log, 'Composition summary')).toEqual({ calls: 2, cost: 0.0016 });
        expect(logData(log, 'Missing line')).toBeUndefined();
    });

    it('splits the fixture into the two cases without losing rows', () => {
        const rows = curiousRows();
        const gymshark = caseRows(rows, 'gymshark');
        expect(gymshark).toHaveLength(61);
        expect(gymshark.length + caseRows(rows, 'mattress').length).toBe(rows.length);
    });

    it('recognizes expected and unexpected choices', () => {
        expect(QUESTIONS).toHaveLength(10);
        const check = (n: number, s: SummaryView, selection = 'llm') => QUESTIONS[n - 1]!.check(s, selection);
        expect(check(1, summary([['longevity', {}]]))).toBe(true);
        expect(check(1, summary([['audience', {}]]))).toBe(false);
        expect(check(4, summary([['explore', { formats: ['video'], minDays: 60 }]]))).toBe(true);
        expect(check(4, summary([['explore', { formats: ['image'], minDays: 60 }]]))).toBe(false);
        expect(check(5, summary([], ['question-not-covered']))).toBe(true);
        expect(check(8, summary([['messaging', { advertisers: ['Eminflex', 'Permaflex'] }]]))).toBe(true);
        expect(check(8, summary([['messaging', { advertisers: ['Eminflex'] }]]))).toBe(false);
    });

    it('writes one table row per run and the totals', () => {
        const row: RealRunOutcome = {
            label: '1',
            question: 'q',
            expected: 'longevity',
            asExpected: true,
            status: 'SUCCEEDED',
            modules: 'longevity',
            layout: 'llm',
            llmCalls: 2,
            inputTokens: 1,
            outputTokens: 2,
            llmCostUsd: 0.002,
            runCostUsd: 0.001,
            scraperCostUsd: 0,
            ads: 60,
            durationSecs: 9,
            memMaxMb: 100,
        };
        const text = resultsMarkdown(
            [row, { ...row, label: '2', asExpected: false, layout: 'fallback' }],
            '2026-12-21',
        );
        expect(text).toContain('Scelte attese: 1 su 2');
        expect(text).toContain('Costo totale: 0.0060 $');
    });
});
