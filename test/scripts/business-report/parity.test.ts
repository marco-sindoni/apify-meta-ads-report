import { describe, expect, it } from 'vitest';
import { summaryMarkdown, recordsOfPeriod } from '../../../scripts/telemetry-report.js';
import { reportFor, telemetryItems } from './helpers.js';

const pct = (n: number, total: number) => (total === 0 ? '0%' : `${Math.round((n / total) * 100)}%`);

describe('business report and telemetry summary agree (spec 015 US3)', () => {
    it('has the same counts as the spec 013 summary', async () => {
        const { records } = recordsOfPeriod(telemetryItems(), '2027-01', '2027-01');
        const md = summaryMarkdown(records, '2027-01', '2027-01');
        const r = (await reportFor(['--from', '2027-01'])).runs!;
        expect(md).toContain(`Run dei clienti: **${r.customerRuns}**`);
        for (const [k, n] of [...r.outcomes, ...r.reasons, ...r.perDay, ...r.modules, ...r.languages]) {
            expect(md).toContain(`| ${k} | ${n} | ${pct(n, r.customerRuns)} |`);
        }
        for (const [k, n] of r.layout) expect(md).toContain(`| ${k} | ${n} | ${pct(n, r.delivered)} |`);
    });
});
