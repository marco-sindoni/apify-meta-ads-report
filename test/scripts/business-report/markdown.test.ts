import { describe, expect, it } from 'vitest';
import { renderReportMarkdown } from '../../../scripts/business-report/markdown.js';
import { fakeReader, reportFor } from './helpers.js';

describe('business report summary (spec 015 FR-003)', () => {
    it('lists the key numbers with the previous period', async () => {
        const md = renderReportMarkdown(await reportFor(['--from', '2027-01']));
        expect(md).toContain('# Andamento gennaio 2027');
        expect(md).toContain('- Run dei clienti: 10 (periodo precedente: 10), riuscite 80% (periodo precedente: 80%)');
        expect(md).toContain('- Ricavo stimato: 1,29 $ – 1,71 $ lordi, per te 1,03 $ – 1,37 $');
        expect(md).toContain('- Costo IA medio per run: 0,0025 $');
        expect(md).toContain('su 6,00 $ di limite');
        expect(md).not.toContain('Nessun confronto');
    });

    it('works without telemetry and without comparison', async () => {
        const md = renderReportMarkdown(await reportFor(['--from', '2026-12'], fakeReader({ failTelemetry: true })));
        expect(md).toContain('- Run dei clienti: telemetria non disponibile');
        expect(md).toContain('- Nessun confronto con il periodo precedente');
        expect(md).toContain('Note: Telemetria non disponibile');
    });

    it('never holds customer questions', async () => {
        expect(renderReportMarkdown(await reportFor(['--from', '2027-01']))).not.toContain('hair salons');
    });
});
