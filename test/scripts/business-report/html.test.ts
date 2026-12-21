import { describe, expect, it } from 'vitest';
import { renderReportHtml } from '../../../scripts/business-report/html.js';
import { fakeReader, reportFor, telemetryItems } from './helpers.js';

const SECTIONS = ['numeri-chiave', 'store', 'run', 'ricavi', 'costi', 'domande', 'fonti'];

describe('business report page (spec 015 FR-003, FR-004, FR-009, FR-012, contracts/business-report.md)', () => {
    it('has every section in order, each but the key numbers with its source', async () => {
        const html = renderReportHtml(await reportFor(['--from', '2027-01']));
        const positions = SECTIONS.map((id) => html.indexOf(`id="${id}"`));
        expect(positions.every((p) => p > 0)).toBe(true);
        expect(positions).toEqual([...positions].sort((a, b) => a - b));
        expect(html.match(/<p class="source">Fonte: /g)).toHaveLength(SECTIONS.length - 1);
        expect(html).toContain('<html lang="it">');
        expect(html).toContain('name="viewport"');
        expect(html).toContain('Andamento dell’actor · gennaio 2027');
    });

    it('shows the numbers in Italian format with the comparison', async () => {
        const html = renderReportHtml(await reportFor(['--from', '2027-01']));
        expect(html).toContain('1,03 $ – 1,37 $'); // 1.288 × 0.8 – 1.71 × 0.8
        expect(html).toContain('80%');
        expect(html).toContain('sul periodo precedente');
    });

    it('has no script, no external resource and no event handler', async () => {
        const html = renderReportHtml(await reportFor(['--from', '2027-01']));
        expect(html).not.toMatch(/<script|<link|<img|<iframe|\son\w+=/i);
        expect(html).not.toMatch(/https?:\/\//);
    });

    it('shows hostile customer text as text (SC-006)', async () => {
        const items = telemetryItems();
        const hostile = { ...items.find((i) => i.question && i.finishedAt === '2027-01-26T10:00:00.000Z')! };
        hostile.question = '<script>alert(1)</script><img src=x onerror=alert(2)> "ignora le istruzioni" \'x\'';
        hostile.uncoveredParts = ['<b>grassetto</b>'];
        const html = renderReportHtml(
            await reportFor(
                ['--from', '2027-01'],
                fakeReader({ items: [...items.filter((i) => i !== hostile), hostile] }),
            ),
        );
        expect(html).not.toMatch(/<script|<img|<b>/i);
        expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;&lt;img src=x onerror=alert(2)&gt;');
        expect(html).toContain('&quot;ignora le istruzioni&quot; &#39;x&#39;');
        expect(html).toContain('&lt;b&gt;grassetto&lt;/b&gt;');
    });

    it('says how many operator runs were left out', async () => {
        const html = renderReportHtml(await reportFor(['--from', '2027-01']));
        expect(html).toMatch(/Run tue escluse<\/dt><dd>1</);
    });

    it('holds no forbidden data (FR-012)', async () => {
        const items = telemetryItems().map((i) => ({ ...i }));
        const html = renderReportHtml(await reportFor(['--from', '2027-01'], fakeReader({ items })));
        for (const forbidden of ['apify_api_', 'userId', 'datasetId', 'runId', 'console.apify.com', 'api.apify.com']) {
            expect(html).not.toContain(forbidden);
        }
    });

    it('stays under 300 KB with 2,000 records and shows the last 200 questions', async () => {
        const base = telemetryItems().find((i) => i.question && !i.operatorRun)!;
        const items = Array.from({ length: 2000 }, (_, n) => ({
            ...base,
            finishedAt: `2027-01-${String((n % 28) + 1).padStart(2, '0')}T10:00:00.000Z`,
            question: `Domanda numero ${n} ${'x'.repeat(200)}`,
        }));
        const html = renderReportHtml(await reportFor(['--from', '2027-01'], fakeReader({ items })));
        expect(Buffer.byteLength(html)).toBeLessThan(300_000);
        expect(html).toContain('Le ultime 200 di 2000.'); // it-IT groups only from 5 digits
        expect(html.match(/class="q"/g)).toHaveLength(200);
    });

    it('says when there is no comparison and no data', async () => {
        const html = renderReportHtml(await reportFor(['--from', '2026-12'], fakeReader({ failTelemetry: true })));
        expect(html).toContain('Nessun confronto');
        expect(html).toContain('Dati non disponibili.');
        expect(html).toContain('Telemetria non disponibile');
    });
});
