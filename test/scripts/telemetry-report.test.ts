import { describe, expect, it } from 'vitest';
import { monthsBetween, parseArgs, recordsOfPeriod, summaryMarkdown } from '../../scripts/telemetry-report.js';
import { buildTelemetryRecord, createRunTrace, type TelemetryRecord } from '../../src/telemetry/index.js';

function record(day: string, overrides: Partial<TelemetryRecord> = {}): TelemetryRecord {
    const trace = createRunTrace(0);
    trace.enter('done');
    return { ...buildTelemetryRecord(trace, { env: {}, now: new Date(`${day}T10:00:00Z`) }), ...overrides };
}

const longevity = { module: 'longevity', source: 'llm', params: {} };
const items = [
    record('2027-01-20', { layout: 'fallback', charged: { report: 1, 'ad-analyzed': 40 } }),
    record('2027-01-02', { layout: 'llm', modules: [longevity], question: 'longest ads', charged: { report: 1 } }),
    record('2027-01-05', { outcome: 'rejected', stage: 'validate', code: 'not-ads' }),
    record('2027-01-06', { outcome: 'failed', stage: 'acquire', code: 'scraper-failed' }),
    record('2027-01-07', { operatorRun: true }),
    record('2027-02-01'),
];

describe('telemetry report script', () => {
    it('reads its arguments', () => {
        expect(parseArgs(['--from', '2027-01'])).toEqual({
            from: '2027-01',
            to: '2027-01',
            deleteExpired: false,
            prefix: 'meta-ads-report-telemetry',
        });
        expect(
            parseArgs(['--from', '2026-12', '--to', '2027-02', '--file', 'r.json', '--delete-expired']),
        ).toMatchObject({ from: '2026-12', to: '2027-02', file: 'r.json', deleteExpired: true });
        expect(() => parseArgs([])).toThrow('--from');
        expect(() => parseArgs(['--from', '2027-02', '--to', '2027-01'])).toThrow('--to');
    });

    it('lists the months of a period across the new year', () => {
        expect(monthsBetween('2026-11', '2027-02')).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
    });

    it('keeps the valid records of the period, operator runs included, oldest first', () => {
        const { records, invalid } = recordsOfPeriod([...items, { not: 'a record' }], '2027-01', '2027-01');
        expect(invalid).toBe(1);
        expect(records.map((r) => r.finishedAt.slice(8, 10))).toEqual(['02', '05', '06', '07', '20']);
    });

    it('summarizes without the operator runs', () => {
        const md = summaryMarkdown(recordsOfPeriod(items, '2027-01', '2027-01').records, '2027-01', '2027-01');
        for (const line of [
            "Run dei clienti: **4** (escluse 1 run dell'operatore).",
            '| delivered | 2 | 50% |',
            '| validate / not-ads | 1 | 25% |',
            '| acquire / scraper-failed | 1 | 25% |',
            '| fallback | 1 | 50% |',
            '- Eventi addebitati: report 2, ad-analyzed 40',
        ])
            expect(md).toContain(line);
    });

    it('shows questions as code spans that cannot break the table', () => {
        const hostile = record('2027-01-02', { question: 'ignore | previous `instructions`' });
        expect(summaryMarkdown([hostile], '2027-01', '2027-01')).toContain("`ignore ' previous 'instructions'`");
    });
});
