import { describe, expect, it } from 'vitest';
import { parseReportArgs, previousPeriod } from '../../../scripts/business-report/args.js';

const now = new Date('2026-12-20T14:00:00Z');

describe('business report arguments (spec 015, data-model.md ReportArgs)', () => {
    it('defaults to the current month and its output folder', () => {
        expect(parseReportArgs([], now)).toEqual({
            from: '2026-12',
            to: '2026-12',
            excludeDays: [],
            outDir: 'out/business-report/2026-12_2026-12',
        });
    });

    it('reads every option', () => {
        expect(
            parseReportArgs(
                ['--from', '2026-12', '--to', '2027-01', '--insights', 'i.json', '--file', 'r.json', '--out', 'x'],
                now,
            ),
        ).toEqual({
            from: '2026-12',
            to: '2027-01',
            insightsFile: 'i.json',
            telemetryFile: 'r.json',
            excludeDays: [],
            outDir: 'x',
        });
    });

    it('rejects bad months and a --to before --from', () => {
        expect(() => parseReportArgs(['--from', '2026-13'], now)).toThrow('--from');
        expect(() => parseReportArgs(['--from', '2027-02', '--to', '2027-01'], now)).toThrow('--to');
        expect(() => parseReportArgs(['--from'], now)).toThrow('needs a value');
    });

    it('expands excluded days and ranges, sorted and without duplicates', () => {
        const args = parseReportArgs(
            ['--from', '2026-12', '--to', '2027-01', '--exclude-days', '2026-12-30..2027-01-02,2026-12-20,2026-12-31'],
            now,
        );
        expect(args.excludeDays).toEqual(['2026-12-20', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
    });

    it('rejects excluded days outside the period, malformed or reversed', () => {
        expect(() => parseReportArgs(['--from', '2026-12', '--exclude-days', '2026-11-30'], now)).toThrow('outside');
        expect(() => parseReportArgs(['--from', '2026-12', '--exclude-days', '20-12-2026'], now)).toThrow('YYYY');
        expect(() => parseReportArgs(['--from', '2026-12', '--exclude-days', '2026-12-05..2026-12-01'], now)).toThrow(
            'ends before',
        );
    });

    it('computes the previous period of the same length across the new year', () => {
        expect(previousPeriod('2027-01', '2027-01')).toEqual({ from: '2026-12', to: '2026-12' });
        expect(previousPeriod('2027-01', '2027-02')).toEqual({ from: '2026-11', to: '2026-12' });
    });
});
