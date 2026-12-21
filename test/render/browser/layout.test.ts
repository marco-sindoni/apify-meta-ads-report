import { afterAll, describe, expect, it } from 'vitest';
import type { AcceptedResult } from '../../../src/data/types.js';
import { MAX_BARS, PAGE_SIZE } from '../../../src/render/browser/components/chart-data.js';
import { composeWith, manyAds, metaFor, render } from '../helpers.js';
import { closeBrowser, openReport } from './helpers.js';

afterAll(closeBrowser);

const PAGES = 38;

/** 38 pages with long names and 1,000 running ads. */
function manyPages(): AcceptedResult {
    const data = manyAds(1000);
    const ads = data.ads.map((a, i) => ({
        ...a,
        advertiserId: `page-${i % PAGES}`,
        advertiserName: `A page with quite a long name, number ${i % PAGES}`,
        active: true,
        daysRunning: 1 + i,
    }));
    return { ...data, ads };
}

const LAYOUT = `root = Stack([kpis, bars, table, empty])
kpis = Stack([Card([TextContent("Ads", "small"), TextContent("{{longevity.metrics.activeAds}}", "large-heavy")]), Card([TextContent("Longest", "small"), TextContent("{{longevity.metrics.longestDays}}", "large-heavy")])], "row")
c = Query("get_report_data", {key: "longevity.byAdvertiser"}, [])
q = Query("get_report_data", {key: "longevity.ads"}, [])
n = Query("get_report_data", {key: "longevity.notes"}, [])
bars = Card([CardHeader("By page"), HorizontalBarChart(c.advertiser, [Series("Ads", c.activeAds)])])
table = Card([Table([Col("Page", q.advertiser), Col("Days", q.daysRunning), Col("Format", q.format), Col("Offers", q.offers), Col("Call", q.cta), Col("Start", q.startDate), Col("Reach", q.euReach), Col("Link", q.libraryUrl)])])
empty = Card([CardHeader("Notes"), Table([Col("Note", n.message)])])`;

describe('large data and small screens', async () => {
    const data = manyPages();
    const composition = await composeWith(data, { layout: LAYOUT });
    const report = render(composition, metaFor(data));

    it.each([360, 1280])('fits %i px without horizontal overflow', async (width) => {
        expect(composition.origin.layout).toBe('llm');
        const r = await openReport(report.html, { width });
        const { page } = r;
        expect(
            await page.evaluate<number>('document.documentElement.scrollWidth - window.innerWidth'),
        ).toBeLessThanOrEqual(0);
        // The chart shows at most MAX_BARS bars, the rest together, and has no inner scroll.
        expect(await page.locator('.r-hbar-row').count()).toBe(MAX_BARS);
        expect(await page.locator('.r-hbar-label').last().innerText()).toMatch(/^Other \(\d+\)$/);
        const inner = await page.$$eval('.r-chart', (els) =>
            els.some((e) => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1),
        );
        expect(inner).toBe(false);
        expect(await page.locator('.r-table >> nth=0').locator('tbody tr').count()).toBe(PAGE_SIZE);
        expect(await page.innerText('.r-pager')).toMatch(/Page 1 of \d+/);
        expect(await page.locator('.r-empty', { hasText: 'No data' }).count()).toBe(1);
        expect(r.pageErrors).toEqual([]);
        await r.close();
    });

    it('pages through the table', async () => {
        const r = await openReport(report.html);
        const first = await r.page.innerText('.r-table tbody tr >> nth=0');
        await r.page.locator('.r-pager button', { hasText: 'Next' }).click();
        expect(await r.page.innerText('.r-pager')).toMatch(/Page 2 of/);
        expect(await r.page.innerText('.r-table tbody tr >> nth=0')).not.toBe(first);
        await r.close();
    });
});
