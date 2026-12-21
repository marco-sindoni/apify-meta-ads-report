import { afterAll, describe, expect, it } from 'vitest';
import { milano, newYork } from '../../modules/helpers.js';
import { composeWith, metaFor, render, RICH_LAYOUT_IT, SIMPLE_LAYOUT_EN } from '../helpers.js';
import { closeBrowser, openInIframe, openReport } from './helpers.js';

const mi = milano();
const ny = newYork();

afterAll(closeBrowser);

describe('self-contained report offline (US1, SC-001)', () => {
    it('Milan, LLM layout: every section visible, no request, no error', async () => {
        const report = await render(
            await composeWith(mi, { layout: RICH_LAYOUT_IT, question: 'chi contattare' }),
            metaFor(mi),
        );
        const r = await openReport(report.html);
        const text = await r.page.innerText('body');
        for (const expected of ['Report di mercato da Google Maps', 'Lead trovati', 'Tabella', 'Dove sono']) {
            expect(text).toContain(expected);
        }
        expect(await r.page.locator('.r-table tbody tr').count()).toBeGreaterThan(5);
        expect(await r.page.locator('.r-map-point').count()).toBeGreaterThan(5);
        expect(await r.page.locator('.r-unavailable').count()).toBe(0);
        expect(r.requests).toEqual([]);
        expect(r.consoleErrors).toEqual([]);
        expect(r.pageErrors).toEqual([]);
        await r.close();
    });

    it('New York, LLM layout and fallback', async () => {
        for (const layout of [SIMPLE_LAYOUT_EN, undefined]) {
            const report = await render(await composeWith(ny, layout ? { layout } : {}), metaFor(ny, 'New York'));
            const r = await openReport(report.html);
            const text = await r.page.innerText('body');
            expect(text).toContain('Google Maps market report');
            expect(await r.page.locator('.r-card').count()).toBeGreaterThan(1);
            expect(await r.page.locator('.r-table').count()).toBeGreaterThan(0);
            expect(r.requests).toEqual([]);
            expect(r.consoleErrors).toEqual([]);
            expect(r.pageErrors).toEqual([]);
            await r.close();
        }
    });

    it('works inside a sandboxed iframe like the Apify console (US1.3)', async () => {
        const report = await render(await composeWith(ny, { layout: SIMPLE_LAYOUT_EN }), metaFor(ny, 'New York'));
        const r = await openInIframe(report.html);
        expect(await r.frameText()).toContain('Restaurants to contact first');
        expect(r.requests).toEqual([]);
        expect(r.pageErrors).toEqual([]);
        await r.close();
    });

    it('a failing section shows the fixed text and the rest renders (FR-010)', async () => {
        // An invalid number locale makes every number formatting throw: tables and charts fail, text stays.
        const layout = `root = Stack([ok, bad, after])
ok = TextContent("Before the broken section")
q = Query("get_report_data", {key: "leads.all"}, [])
bad = Card([Table([Col("Reviews", q.reviewsCount)])])
after = TextContent("After the broken section")`;
        const report = await render(await composeWith(ny, { layout }), metaFor(ny, 'New York'));
        const html = report.html.replace('"numberLocale":"en-US"', '"numberLocale":"not a locale!"');
        expect(html).not.toBe(report.html);
        const r = await openReport(html);
        const text = await r.page.innerText('body');
        expect(text).toContain('Before the broken section');
        expect(text).toContain('After the broken section');
        expect(await r.page.locator('.r-unavailable').count()).toBe(1);
        expect(text).toContain('This section is not available');
        await r.close();
    });
});
