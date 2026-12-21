import { afterAll, describe, expect, it } from 'vitest';
import { MAX_BARS, PAGE_SIZE } from '../../../src/render/browser/components/chart-data.js';
import { composeWith, manyPlaces, metaFor, render } from '../helpers.js';
import { closeBrowser, openReport } from './helpers.js';
import { encodeJsonForScript } from '../../../src/render/embed.js';

afterAll(closeBrowser);

/** Many categories (both fixtures together) and 1,000 rows. */
const LAYOUT = `root = Stack([kpis, cats, table, empty])
kpis = Stack([Card([TextContent("Leads", "small"), TextContent("{{leads.metrics.leadCount}}", "large-heavy")]), Card([TextContent("Places", "small"), TextContent("{{leads.metrics.placesAnalyzed}}", "large-heavy")])], "row")
c = Query("get_report_data", {key: "leads.byCategory"}, [])
q = Query("get_report_data", {key: "leads.all"}, [])
n = Query("get_report_data", {key: "leads.notes"}, [])
cats = Card([CardHeader("By category"), HorizontalBarChart(c.label, [Series("Leads", c.count)])])
table = Card([Table([Col("Name", q.name), Col("Category", q.category), Col("Gaps", q.gaps), Col("Website", q.website), Col("Phone", q.phone), Col("Reviews", q.reviewsCount), Col("Rating", q.rating), Col("Score", q.score)])])
empty = Card([CardHeader("Notes"), Table([Col("Note", n.message)])])`;

describe('large data and small screens (US4, SC-006)', async () => {
    const data = manyPlaces(1000);
    const composition = await composeWith(data, { layout: LAYOUT });
    const rendered = await render(composition, metaFor(data));
    // The leads module groups categories itself (top 8); to check the chart with New York's 38 primary
    // categories, the embedded aggregate is replaced with 38 rows.
    const categories = 38;
    const rows = Array.from({ length: categories }, (_, i) => ({
        key: `c${i}`,
        label: `Category ${i}`,
        count: 100 - i,
    }));
    const report = {
        ...rendered,
        html: rendered.html.replace(
            /(<script type="application\/json" id="report-data">)(.*?)(<\/script>)/s,
            (_m, a: string, body: string, c: string) => {
                const parsed = JSON.parse(body) as Record<string, unknown>;
                parsed['leads.byCategory'] = rows;
                return a + encodeJsonForScript(parsed) + c;
            },
        ),
    };

    for (const width of [360, 1280]) {
        it(`fits ${width} px without horizontal overflow`, async () => {
            expect(composition.origin.layout).toBe('llm');
            const r = await openReport(report.html, { width });
            const { page } = r;
            const overflow = await page.evaluate<number>('document.documentElement.scrollWidth - window.innerWidth');
            expect(overflow).toBeLessThanOrEqual(0);
            // the chart shows at most MAX_BARS bars and has no inner scroll
            const bars = await page.locator('.r-hbar-row').count();
            expect(categories).toBeGreaterThan(MAX_BARS);
            expect(bars).toBe(MAX_BARS);
            expect(await page.locator('.r-hbar-label').last().innerText()).toMatch(/^Other \(\d+\)$/);
            const inner = await page.$$eval('.r-chart', (els) =>
                els.some((e) => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1),
            );
            expect(inner).toBe(false);
            // the table is paginated and scrolls inside its card
            expect(await page.locator('.r-table >> nth=0').locator('tbody tr').count()).toBe(PAGE_SIZE);
            expect(await page.innerText('.r-pager')).toMatch(/Page 1 of \d+/);
            // empty table shows the fixed text
            expect(await page.locator('.r-empty', { hasText: 'No data' }).count()).toBe(1);
            expect(r.pageErrors).toEqual([]);
            await r.close();
        });
    }

    it('pages through the table', async () => {
        const r = await openReport(report.html);
        const first = await r.page.innerText('.r-table tbody tr >> nth=0');
        await r.page.locator('.r-pager button', { hasText: 'Next' }).click();
        expect(await r.page.innerText('.r-pager')).toMatch(/Page 2 of/);
        expect(await r.page.innerText('.r-table tbody tr >> nth=0')).not.toBe(first);
        await r.close();
    });
});
