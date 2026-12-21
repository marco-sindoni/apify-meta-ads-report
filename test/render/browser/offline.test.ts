import { afterAll, describe, expect, it } from 'vitest';
import { curious, official } from '../../modules/helpers.js';
import { composeWith, metaFor, render, RICH_LAYOUT_IT, SIMPLE_LAYOUT_EN } from '../helpers.js';
import { closeBrowser, openInIframe, openReport } from './helpers.js';

const it_ = curious('it');
const en = curious('en');

afterAll(closeBrowser);

describe('self-contained report offline', () => {
    it('Italian LLM layout: every section visible, no request, no error', async () => {
        const composition = await composeWith(it_, {
            layout: RICH_LAYOUT_IT,
            question: 'offerte',
            runs: [{ module: 'messaging' }],
        });
        expect(composition.origin.layout).toBe('llm');
        const r = await openReport(render(composition, metaFor(it_)).html);
        const text = await r.page.innerText('body');
        for (const expected of ['Report sugli annunci dei concorrenti', 'Cosa promettono i concorrenti', 'Offerte'])
            expect(text).toContain(expected);
        expect(await r.page.locator('.r-hbar-row').count()).toBeGreaterThan(3);
        await r.page.getByRole('tab', { name: 'Leve' }).click();
        expect(await r.page.locator('.r-pie path, .r-pie .r-legend li').count()).toBeGreaterThan(3);
        await r.page.getByRole('tab', { name: 'Annunci' }).click();
        expect(await r.page.locator('.r-table tbody tr').count()).toBeGreaterThan(5);
        expect(await r.page.locator('.r-unavailable').count()).toBe(0);
        expect(r.requests).toEqual([]);
        expect(r.consoleErrors).toEqual([]);
        expect(r.pageErrors).toEqual([]);
        await r.close();
    });

    it.each([
        ['LLM layout', en, SIMPLE_LAYOUT_EN],
        ['standard layout', en, undefined],
        ['standard layout, other scraper', official('en'), undefined],
    ] as const)('English, %s', async (_name, data, layout) => {
        const r = await openReport(render(await composeWith(data, layout ? { layout } : {}), metaFor(data)).html);
        expect(await r.page.innerText('body')).toContain('Competitor ads report');
        expect(await r.page.locator('.r-table').count()).toBeGreaterThan(0);
        expect(await r.page.locator('.r-unavailable').count()).toBe(0);
        expect(r.requests).toEqual([]);
        expect(r.consoleErrors).toEqual([]);
        expect(r.pageErrors).toEqual([]);
        await r.close();
    });

    it('works inside a sandboxed iframe like the Apify console', async () => {
        const r = await openInIframe(render(await composeWith(en, { layout: SIMPLE_LAYOUT_EN }), metaFor(en)).html);
        expect(await r.frameText()).toContain('Ads that keep running');
        expect(r.requests).toEqual([]);
        expect(r.pageErrors).toEqual([]);
        await r.close();
    });

    it('a failing section shows the fixed text and the rest renders', async () => {
        // An invalid number locale makes every number formatting throw: tables and charts fail, text stays.
        const layout = `root = Stack([ok, bad, after])
ok = TextContent("Before the broken section")
q = Query("get_report_data", {key: "longevity.ads"}, [])
bad = Card([Table([Col("Days", q.daysRunning)])])
after = TextContent("After the broken section")`;
        const report = render(await composeWith(en, { layout }), metaFor(en));
        const html = report.html.replace('"numberLocale":"en-US"', '"numberLocale":"not a locale!"');
        expect(html).not.toBe(report.html);
        const r = await openReport(html);
        const text = await r.page.innerText('body');
        expect(text).toContain('Before the broken section');
        expect(text).toContain('After the broken section');
        expect(text).toContain('This section is not available');
        expect(await r.page.locator('.r-unavailable').count()).toBe(1);
        await r.close();
    });
});
