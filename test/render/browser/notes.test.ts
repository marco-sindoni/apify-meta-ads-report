import { afterAll, describe, expect, it } from 'vitest';
import type { Composition } from '../../../src/compose/types.js';
import { curious } from '../../modules/helpers.js';
import { composeWith, metaFor, render } from '../helpers.js';
import { closeBrowser, openReport } from './helpers.js';

afterAll(closeBrowser);

const text = async (r: Awaited<ReturnType<typeof openReport>>, selector: string) =>
    (await r.page.locator(selector).first().textContent()) ?? '';

describe('header and notes', () => {
    it('Italian: header with the pages, fixed note text and generated text apart', async () => {
        const data = curious('it');
        const composition: Composition = {
            ...(await composeWith(data)),
            notes: [
                {
                    code: 'question-not-covered',
                    message: 'Part of the question is not covered.',
                    details: [{ generated: 'La spesa non è nei dati.' }],
                },
            ],
        };
        const meta = {
            ...metaFor(data),
            source: { kind: 'advertisers' as const, names: ['Gymshark', 'Eminflex'] },
            adCount: 1250,
        };
        const r = await openReport(render(composition, meta).html);
        try {
            expect(await text(r, '.r-header h1')).toBe('Report sugli annunci dei concorrenti');
            const line = await text(r, '.r-meta');
            expect(line).toContain('Pagine: Gymshark, Eminflex');
            expect(line).toContain('1.250 annunci analizzati');
            expect(line).toContain('Generato il 21 dicembre 2026');

            const note = '.r-notes li[data-code="question-not-covered"]';
            expect(await text(r, note)).toContain('Una parte della domanda non è coperta');
            expect(await text(r, note)).not.toContain('Part of the question');
            expect(await text(r, `${note} .r-generated`)).toContain('La spesa non è nei dati.');
            expect(await text(r, `${note} .r-generated`)).toContain('Testo scritto dal compositore AI');
            expect(await text(r, '.r-provenance')).toContain('non realizzato né approvato da Meta');
        } finally {
            await r.close();
        }
    });

    it('English from a dataset: header and the note about the standard layout', async () => {
        const data = curious('en');
        const meta = { ...metaFor(data), source: { kind: 'dataset' as const, datasetId: 'abc123' } };
        const r = await openReport(render(await composeWith(data), meta).html);
        try {
            expect(await text(r, '.r-header h1')).toBe('Competitor ads report');
            const line = await text(r, '.r-meta');
            expect(line).toContain('Dataset: abc123');
            expect(line).toContain('120 ads analyzed');
            expect(line).toContain('Generated on December 21, 2026');
            expect(await text(r, '.r-notes')).toMatch(/standard (report or )?layout/);
            expect(await text(r, '.r-provenance')).toContain('not made or endorsed by Meta');
        } finally {
            await r.close();
        }
    });
});
