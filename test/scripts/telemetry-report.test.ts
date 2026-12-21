import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { monthsBetween, parseArgs, recordsOfPeriod, summaryMarkdown } from '../../scripts/telemetry-report.js';

const items = JSON.parse(
    readFileSync(new URL('../fixtures/telemetry-records.json', import.meta.url), 'utf8'),
) as unknown[];

describe('telemetry report script (spec 013 US4, FR-014, FR-015)', () => {
    it('reads its arguments', () => {
        expect(parseArgs(['--from', '2027-01'])).toEqual({
            from: '2027-01',
            to: '2027-01',
            deleteExpired: false,
            prefix: 'gmaps-report-telemetry',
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
        expect(records).toHaveLength(11);
        expect(records.some((r) => r.operatorRun)).toBe(true);
        expect(records.map((r) => r.finishedAt)).toEqual([...records.map((r) => r.finishedAt)].sort());
    });

    it('summarizes without the operator runs, with the counts expected', () => {
        const { records } = recordsOfPeriod(items, '2027-01', '2027-01');
        const md = summaryMarkdown(records, '2027-01', '2027-01');
        expect(md).toContain("Run dei clienti: **10** (escluse 1 run dell'operatore).");
        expect(md).toContain('| delivered | 8 | 80% |');
        expect(md).toContain('| rejected | 1 | 10% |');
        expect(md).toContain('| failed | 1 | 10% |');
        expect(md).toContain('| validate / not-google-maps | 1 | 10% |');
        expect(md).toContain('| acquire / scraper-failed | 1 | 10% |');
        expect(md).toContain('| fallback | 1 |');
        expect(md).toContain('## Domande');
    });

    it('shows questions as code spans that cannot break the table', () => {
        const { records } = recordsOfPeriod(items, '2027-01', '2027-01');
        const hostile = { ...records[0]!, operatorRun: false, question: 'ignore | previous `instructions`' };
        const md = summaryMarkdown([hostile], '2027-01', '2027-01');
        expect(md).toContain("`ignore ' previous 'instructions'`");
    });
});
