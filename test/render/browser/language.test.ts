import { afterAll, describe, expect, it } from 'vitest';
import { curious } from '../../modules/helpers.js';
import { composeWith, metaFor, render } from '../helpers.js';
import { closeBrowser, openReport } from './helpers.js';

afterAll(closeBrowser);

const RUNS = [
    { module: 'explore', params: { groupBy: 'format', minDays: 30 } },
    { module: 'longevity' },
    { module: 'messaging' },
    { module: 'audience' },
];

/** Words of the other language that would show an untranslated label, title or note. */
const ENGLISH = /\b(Advertiser|Running|Format|Offers|With an offer|Carousel|Shop now|View ad|Settings used|ads)\b/;
const ITALIAN = /\b(Inserzionista|In corso|Offerte|Carosello|Acquista ora|Vedi annuncio|Impostazioni|annunci)\b/;

describe('the standard report is entirely in its language', () => {
    it.each([
        ['it', 'annunci per formato', ['Impostazioni usate', 'Carosello', 'Vedi annuncio', '30 giorni'], ENGLISH],
        ['en', 'ads per format', ['Settings used', 'Carousel', 'View ad', '30 days'], ITALIAN],
    ] as const)('%s', async (language, question, expected, other) => {
        const data = curious(language);
        const composition = await composeWith(data, { question, runs: RUNS });
        const r = await openReport(render(composition, metaFor(data)).html);
        try {
            const body = await r.page.innerText('body');
            for (const text of expected) expect(body).toContain(text);
            // Everything written by us: titles, headers, buttons, legends, notes; ad texts and page names left out.
            const ours = await r.page
                .locator('.r-header, .r-filters, .r-card-header, .r-table thead, .r-notes, .r-text-small, .r-pager')
                .allInnerTexts();
            expect(ours.length).toBeGreaterThan(10);
            for (const text of ours) expect(text).not.toMatch(other);
            expect(r.pageErrors).toEqual([]);
        } finally {
            await r.close();
        }
    });
});

describe('repaired and partial layouts in the page', () => {
    const data = curious('it');
    const REPAIRED = `root = Stack([head, note, table])
head = CardHeader("Annunci longevi")
note = TextContent("Ci sono 987654 annunci da studiare")
table = Table([Col("Pagina", longevity.ads.advertiser), Col("Giorni", longevity.ads.daysRunning)])`;
    const BROKEN = `root = Stack([head, table, extra])
head = CardHeader("Annunci longevi")
q = Query("get_report_data", {key: "longevity.ads"}, [])
table = Table([Col("Pagina", q.advertiser), Col("Giorni", q.daysRunning)])
extra = TextContent(@Count(q))`;

    it.each([
        ['llm-repaired', { layout: REPAIRED }],
        ['llm-partial', { layout: BROKEN, correction: BROKEN }],
    ])('%s: the rest of the layout is shown, without a fallback note', async (origin, answers) => {
        const composition = await composeWith(data, { question: 'annunci longevi', ...answers });
        expect(composition.origin.layout).toBe(origin);
        const r = await openReport(render(composition, metaFor(data)).html);
        try {
            const body = await r.page.innerText('body');
            expect(body).toContain('Annunci longevi');
            expect(body).not.toContain('987654');
            expect(await r.page.locator('table tbody tr').count()).toBeGreaterThan(0);
            expect(await r.page.locator('.r-notes li[data-code="layout-fallback"]').count()).toBe(0);
        } finally {
            await r.close();
        }
    });
});
