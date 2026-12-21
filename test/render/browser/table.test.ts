import { afterAll, describe, expect, it } from 'vitest';
import type { AcceptedResult } from '../../../src/data/types.js';
import { curious, makeAd, qualityFor } from '../../modules/helpers.js';
import { composeWith, metaFor, render } from '../helpers.js';
import { closeBrowser, openReport } from './helpers.js';

afterAll(closeBrowser);

const LAYOUT = `root = Stack([t])
q = Query("get_report_data", {key: "longevity.ads"}, [])
t = Table([Col("Page", q.advertiser), Col("Days", q.daysRunning), Col("Reach", q.euReach), Col("Start", q.startDate), Col("Link", q.libraryUrl), Col("Text", q.text)])`;
const LAYOUT_IT = LAYOUT.replace('Page', 'Pagina')
    .replace('Days', 'Giorni')
    .replace('Reach', 'Copertura')
    .replace('Start', 'Inizio')
    .replace('"Text"', '"Testo"');

const column = (page: import('playwright').Page, index: number) =>
    page.$$eval(`.r-table tbody tr td:nth-child(${index})`, (cells) => cells.map((c) => c.textContent ?? ''));

const open = async (data: AcceptedResult, layout: string, width = 1280) => {
    const composition = await composeWith(data, { layout });
    expect(composition.origin.layout).toBe('llm');
    return openReport(render(composition, metaFor(data)).html, { width });
};

describe('numbers, dates and links in the table', () => {
    it.each([
        ['it', LAYOUT_IT, /^\d{1,3}(\.\d{3})+$/, /^\d{1,2} [a-z]{3} \d{4}$/, 'Vedi annuncio'],
        ['en', LAYOUT, /^\d{1,3}(,\d{3})+$/, /^[A-Z][a-z]{2} \d{1,2}, \d{4}$/, 'View ad'],
    ] as const)('%s: separators, dates and link text of the language', async (language, layout, big, date, link) => {
        const r = await open(curious(language), layout);
        const reach = (await column(r.page, 3)).filter((t) => t !== '—' && t.length > 3);
        expect(reach.length).toBeGreaterThan(0);
        for (const t of reach) expect(t).toMatch(big);
        for (const t of await column(r.page, 4)) expect(t).toMatch(date);
        expect(new Set(await column(r.page, 5))).toEqual(new Set([link]));
        await r.close();
    });

    it('sorts on the raw value with missing values last', async () => {
        const reaches = [999, 1234, null, 50];
        const ads = reaches.map((euReach, i) => makeAd({ euReach, daysRunning: 40 + i }));
        const data = { ...curious('en'), ads, quality: qualityFor(ads) };
        const r = await open(data, LAYOUT);
        const header = r.page.locator('.r-table th button', { hasText: 'Reach' });
        await header.click(); // numeric: descending first
        expect(await column(r.page, 3)).toEqual(['1,234', '999', '50', '—']);
        await header.click();
        expect(await column(r.page, 3)).toEqual(['50', '999', '1,234', '—']);
        await r.close();
    });
});

describe('long ad texts', () => {
    it('wrap on a wide screen; on a phone every row becomes a card with its labels', async () => {
        const wide = await open(curious('en'), LAYOUT);
        expect(await wide.page.locator('td.r-long').count()).toBeGreaterThan(0);
        expect(await wide.page.locator('thead').isVisible()).toBe(true);
        await wide.close();

        const phone = await open(curious('en'), LAYOUT, 390);
        const cell = phone.page.locator('tbody tr >> nth=0').locator('td >> nth=1');
        expect(await cell.getAttribute('data-label')).toBe('Days');
        expect(await phone.page.locator('thead').isVisible()).toBe(false);
        // Text, link and days of the first ad are all inside the screen.
        const lefts = await phone.page.$$eval('tbody tr:first-child td', (cells) =>
            cells.map((c) => {
                const box = c.getBoundingClientRect();
                return box.left >= 0 && box.right <= 390;
            }),
        );
        expect(lefts.every(Boolean)).toBe(true);
        await phone.close();
    });
});
