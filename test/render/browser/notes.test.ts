import { afterAll, describe, expect, it } from 'vitest';
import type { Composition } from '../../../src/compose/types.js';
import { milano, newYork } from '../../modules/helpers.js';
import { composeWith, metaFor, render, RICH_LAYOUT_IT } from '../helpers.js';
import { closeBrowser, openReport } from './helpers.js';

const mi = milano();
const ny = newYork();

afterAll(closeBrowser);

const text = async (r: Awaited<ReturnType<typeof openReport>>, selector: string) =>
    (await r.page.locator(selector).first().textContent()) ?? '';

describe('header and notes (US6)', () => {
    it('Italian report: header in Italian, notes with fixed Italian text and generated text apart', async () => {
        const base = await composeWith(mi, { layout: RICH_LAYOUT_IT, question: 'chi contattare' });
        const composition: Composition = {
            ...base,
            notes: [
                {
                    code: 'question-not-covered',
                    message: 'Part of the question is not covered.',
                    details: [{ generated: 'La parte sugli orari non è coperta.' }],
                },
            ],
        };
        const meta = { ...metaFor(mi), placeCount: 1250 };
        const r = await openReport((await render(composition, meta)).html);
        try {
            expect(await text(r, '.r-header h1')).toBe('Report di mercato da Google Maps');
            const metaLine = await text(r, '.r-meta');
            expect(metaLine).toContain('Ricerca: ristoranti, farmacie a Milano');
            expect(metaLine).toContain('1.250 attività analizzate');
            expect(metaLine).toContain('Generato il 15 dicembre 2026');

            const note = r.page.locator('.r-notes li[data-code="question-not-covered"]');
            expect(await note.textContent()).toContain('Una parte della domanda non è coperta');
            expect(await note.textContent()).not.toContain('Part of the question');
            const generated = note.locator('.r-generated');
            expect(await generated.textContent()).toContain('La parte sugli orari non è coperta.');
            expect(await generated.textContent()).toContain('Testo scritto dal compositore AI');
            const style = (sel: string) =>
                r.page
                    .locator(sel)
                    .first()
                    .evaluate((e) => {
                        const s = (
                            globalThis as unknown as {
                                getComputedStyle(el: unknown): { fontStyle: string; color: string };
                            }
                        ).getComputedStyle(e);
                        return `${s.fontStyle}|${s.color}`;
                    });
            expect(await style('.r-notes li .r-generated')).not.toBe(await style('.r-notes li > span'));
            expect(await text(r, '.r-provenance')).not.toBe('');
            expect(r.requests).toEqual([]);
        } finally {
            await r.close();
        }
    });

    it('English report from a dataset: header in English and the fallback note', async () => {
        const composition = await composeWith(ny);
        expect(composition.origin.layout).toBe('fallback');
        const meta = {
            source: { kind: 'dataset' as const, datasetId: 'abc123' },
            placeCount: ny.places.length,
            generatedAt: '2026-12-15T10:00:00.000Z',
        };
        const r = await openReport((await render(composition, meta)).html);
        try {
            expect(await text(r, '.r-header h1')).toBe('Google Maps market report');
            const metaLine = await text(r, '.r-meta');
            expect(metaLine).toContain('Dataset: abc123');
            expect(metaLine).toContain(`${ny.places.length} places analyzed`);
            expect(metaLine).toContain('Generated on December 15, 2026');
            const notes = await r.page.locator('.r-notes li').evaluateAll((els) => els.map((e) => e.textContent));
            expect(notes.join(' ')).toMatch(/standard (report or )?layout/);
            expect(await text(r, '.r-notes h2')).toBe('Notes');
        } finally {
            await r.close();
        }
    });
});
