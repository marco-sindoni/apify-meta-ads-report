import { afterAll, describe, expect, it } from 'vitest';
import { milano, newYork } from '../../modules/helpers.js';
import { composeWith, metaFor, render } from '../helpers.js';
import { HOSTILE, hostileData } from '../hostile.js';
import { closeBrowser, openReport } from './helpers.js';

afterAll(closeBrowser);

const BANDS_LAYOUT_IT = `root = Stack([head, chart, table, notesCard])
head = CardHeader("Attività per fascia di voto")
g = Query("get_report_data", {key: "explore.groups"}, [])
n = Query("get_report_data", {key: "explore.notes"}, [])
chart = HorizontalBarChart(g.label, [Series("Attività", g.count)])
table = Table([Col("Fascia", g.label), Col("Attività", g.count), Col("Voto medio", g.avgRating)])
notesCard = Card([CardHeader("Note"), Table([Col("Nota", n.message)])])`;

describe('explore in the browser (spec 009, FR-013a, SC-006)', () => {
    it('Italian report: band labels, Not given and notes in Italian, offline', async () => {
        const composition = await composeWith(milano(), {
            layout: BANDS_LAYOUT_IT,
            question: 'quante attività per CAP e per voto?',
            runs: [
                { module: 'explore', params: { groupBy: 'neighborhood' } },
                { module: 'explore', params: { groupBy: 'ratingBand' }, as: 'bands' },
            ],
        });
        // The layout reads the run named "explore" (grouped by neighborhood: every place Not given).
        const r = await openReport((await render(composition, metaFor(milano()))).html);
        try {
            expect(r.requests).toEqual([]);
            const body = await r.page.innerText('body');
            expect(body).toContain('Non indicato');
            expect(body).toContain('quartiere');
            expect(body).not.toMatch(/Not given|places have no|field\./);
        } finally {
            await r.close();
        }
    });

    it('Italian fallback: rating bands with the decimal comma; English fallback in English', async () => {
        for (const [data, language, expected, absent] of [
            [milano(), 'it', '4,5–5', '4.5–5'],
            [newYork(), 'en', '4.5–5', 'Non indicato'],
        ] as const) {
            const composition = await composeWith(data, {
                question: 'per fascia di voto',
                language,
                runs: [{ module: 'explore', params: { groupBy: 'ratingBand' } }],
            });
            const r = await openReport((await render(composition, metaFor(data))).html);
            try {
                const body = await r.page.innerText('body');
                expect(body).toContain(expected);
                expect(body).not.toContain(absent);
            } finally {
                await r.close();
            }
        }
    });

    it('escapes hostile names and categories in the list and its map', async () => {
        const data = hostileData();
        const composition = await composeWith(data, {
            question: 'attività con voto sotto 3,5',
            runs: [{ module: 'explore', params: { groupBy: 'none', rating: { below: 3.5 } } }],
        });
        const r = await openReport((await render(composition, metaFor(data))).html);
        try {
            expect(r.dialogs).toEqual([]);
            expect(await r.page.locator('img[src="x"]').count()).toBe(0);
            const body = await r.page.innerText('body');
            expect(body).toContain(HOSTILE.img);
            // The settings used are printed in the report language (009 real runs).
            const filters = await r.page.locator('.r-filters').innerText();
            expect(filters).toContain('Impostazioni usate');
            expect(filters).toContain('Voto: sotto 3,5');
            expect(filters).toContain('Raggruppate per: nessuno (elenco di attività)');
        } finally {
            await r.close();
        }
    });
});
