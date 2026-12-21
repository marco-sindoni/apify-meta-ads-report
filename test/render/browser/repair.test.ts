import { afterAll, describe, expect, it } from 'vitest';
import { milano, newYork } from '../../modules/helpers.js';
import { composeWith, metaFor, render } from '../helpers.js';
import { closeBrowser, openReport } from './helpers.js';

afterAll(closeBrowser);

/** A layout the LLM got wrong in two ways that spec 012 repairs: a data key used as a name, digits in a text. */
const layoutFor = (title: string, text: string) => `root = Stack([head, note, table])
head = CardHeader(${JSON.stringify(title)})
note = TextContent(${JSON.stringify(text)})
table = Table([Col("Name", leads.all.name), Col("Score", leads.all.score)])`;

describe('repaired layout in the page (spec 012, US1, SC-005)', () => {
    it.each([
        ['it', milano(), 'Farmacie senza sito web', 'Ci sono 987654 farmacie da chiamare'],
        ['en', newYork(), 'Restaurants without a website', 'There are 987654 restaurants to call'],
    ] as const)(
        '%s: the LLM layout is shown, without the text with digits and without the fallback note',
        async (language, data, title, text) => {
            const composition = await composeWith(data, {
                question: 'leads',
                language,
                layout: layoutFor(title, text),
            });
            expect(composition.origin.layout).toBe('llm-repaired');
            const report = await render(composition, metaFor(data));
            expect(report.html).not.toContain('987654');
            const r = await openReport(report.html);
            try {
                const body = (await r.page.locator('body').textContent()) ?? '';
                expect(body).toContain(title);
                expect(await r.page.locator('table tbody tr').count()).toBeGreaterThan(0);
                expect(await r.page.locator('.r-notes li[data-code="layout-fallback"]').count()).toBe(0);
                expect(r.requests).toEqual([]);
            } finally {
                await r.close();
            }
        },
    );
});

describe('partial layout in the page (spec 012, US4)', () => {
    it('it: the rest of the LLM layout is shown, the broken element is gone, no fallback note', async () => {
        const data = milano();
        const broken = `root = Stack([head, table, extra])
head = CardHeader("Farmacie senza sito web")
q = Query("get_report_data", {key: "leads.all"}, [])
table = Table([Col("Nome", q.name), Col("Punteggio", q.score)])
extra = TextContent(@Count(q))`;
        const { compose } = await import('../../../src/compose/index.js');
        const { FakeLlm, selection } = await import('../../compose/fake-llm.js');
        const composition = await compose({
            question: 'farmacie senza sito web',
            places: data.places,
            quality: data.quality,
            llm: new FakeLlm([
                selection([{ module: 'leads', params: { categories: ['Farmacia'] } }], 'it'),
                broken,
                broken,
            ]),
            logger: { info: () => undefined },
        });
        expect(composition.origin.layout).toBe('llm-partial');
        const r = await openReport((await render(composition, metaFor(data))).html);
        try {
            expect((await r.page.locator('body').textContent()) ?? '').toContain('Farmacie senza sito web');
            expect(await r.page.locator('table tbody tr').count()).toBeGreaterThan(0);
            expect(await r.page.locator('.r-notes li[data-code="layout-fallback"]').count()).toBe(0);
        } finally {
            await r.close();
        }
    });
});
