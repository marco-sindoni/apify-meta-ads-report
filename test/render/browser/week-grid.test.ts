import { afterAll, describe, expect, it } from 'vitest';
import type { AcceptedResult } from '../../../src/data/types.js';
import type { WeekSlot } from '../../../src/modules/hours/schema.js';
import { ZONE_COLORS } from '../../../src/render/components-spec.js';
import { milano, newYork } from '../../modules/helpers.js';
import { composeWith, metaFor, render } from '../helpers.js';
import { HOSTILE } from '../hostile.js';
import { closeBrowser, openReport } from './helpers.js';

afterAll(closeBrowser);

const WEEK_LAYOUT_IT = `root = Stack([head, top, weekCard, bandCard, whoCard])
head = CardHeader("Quando mancano farmacie aperte")
top = TextContent("La fascia più scoperta è {{hours.metrics.topBand}}")
w = Query("get_report_data", {key: "hours.week"}, [])
b = Query("get_report_data", {key: "hours.bands"}, [])
c = Query("get_report_data", {key: "hours.coverers"}, [])
weekCard = Card([CardHeader("La settimana"), WeekGrid(w, "offerShare", "Farmacie aperte")])
bandCard = Card([CardHeader("Fasce scoperte"), Table([Col("Fascia", b.band), Col("Punteggio", b.score)])])
whoCard = Card([CardHeader("Chi è aperto"), Table([Col("Farmacia", c.name), Col("Fasce", c.bandsCovered)])])`;

async function weekReport(
    data: AcceptedResult,
    opts: { width?: number; categories?: string[]; layout?: string; question?: string; language?: string } = {},
) {
    const composition = await composeWith(data, {
        layout: opts.layout ?? WEEK_LAYOUT_IT,
        question: opts.question ?? 'in che orari mancano farmacie aperte?',
        ...(opts.language ? { language: opts.language } : {}),
        runs: [{ module: 'hours', params: { categories: opts.categories ?? ['Farmacia'] } }],
    });
    const report = await render(composition, metaFor(data));
    return { composition, r: await openReport(report.html, opts.width ? { width: opts.width, height: 900 } : {}) };
}

describe('WeekGrid in the browser (spec 008, SC-006)', () => {
    it('draws 168 colored cells with legend, inactive hours hatched, uncovered hours outlined, offline', async () => {
        const { composition, r } = await weekReport(milano());
        try {
            expect(r.requests).toEqual([]);
            expect(r.pageErrors).toEqual([]);
            const week = composition.store.get('hours.week') as WeekSlot[];
            const grid = r.page.locator('.r-week');
            expect(await grid.count()).toBe(1);
            expect(await grid.locator('.r-week-cell').count()).toBe(168);
            const colors = await grid
                .locator('.r-week-cell:not(.r-week-na)')
                .evaluateAll((els) =>
                    els.map(
                        (e) =>
                            (
                                globalThis as unknown as { getComputedStyle(el: unknown): { backgroundColor: string } }
                            ).getComputedStyle(e).backgroundColor,
                    ),
                );
            expect(new Set(colors).size).toBeGreaterThan(2);
            expect(colors.length).toBe(week.filter((s) => s.offerShare !== null).length);
            expect(await grid.locator('.r-week-uncovered').count()).toBe(week.filter((s) => s.uncovered).length);
            const legend = await grid.locator('.r-zone-legend').innerText();
            expect(legend).toContain('Fascia scoperta');
            expect(legend).toMatch(/0\s?%/);
            expect(await grid.locator('.r-zone-legend-item').count()).toBe(ZONE_COLORS.length + 1);
            expect(await grid.innerText()).toContain('Farmacie aperte');
            expect(await grid.innerText()).toContain('lun');
        } finally {
            await r.close();
        }
    });

    it('shows day, hour and value on hover and in the caption on tap; bands and placeholder in Italian', async () => {
        const { r } = await weekReport(milano());
        try {
            const grid = r.page.locator('.r-week');
            const cell = grid.locator('.r-week-cell').nth(2 * 24 + 10); // Wednesday 10-11
            expect(await cell.getAttribute('title')).toBe('mer 10–11: 100%');
            await cell.click();
            expect(await grid.locator('.r-map-selected').innerText()).toBe('mer 10–11: 100%');
            const text = await r.page.locator('body').innerText();
            expect(text).toContain('La fascia più scoperta è lun–sab 20–24');
            expect(text).toContain('dom 19–24');
        } finally {
            await r.close();
        }
    });

    it('turns on phones (days as columns) and stays horizontal on desktop, without horizontal scrolling', async () => {
        for (const [width, narrow] of [
            [360, true],
            [1280, false],
        ] as const) {
            const { r } = await weekReport(newYork(), { categories: [], width });
            try {
                const grid = r.page.locator('.r-week-grid');
                expect(await grid.evaluate((e) => e.classList.contains('r-week-narrow'))).toBe(narrow);
                const box = await grid.boundingBox();
                const cellBox = await r.page.locator('.r-week-cell').first().boundingBox();
                expect(box!.width).toBeLessThanOrEqual(width);
                expect(cellBox!.width).toBeGreaterThan(narrow ? 20 : 15);
                expect(await r.page.evaluate<number>('document.documentElement.scrollWidth')).toBeLessThanOrEqual(
                    width,
                );
            } finally {
                await r.close();
            }
        }
    });

    it('writes days and hours on the English clock', async () => {
        const layout = `root = Stack([g])
w = Query("get_report_data", {key: "hours.week"}, [])
g = WeekGrid(w, "offerOpen")`;
        const { r } = await weekReport(newYork(), {
            categories: [],
            layout,
            question: 'When are restaurants closed?',
            language: 'en',
        });
        try {
            const grid = r.page.locator('.r-week');
            expect(await grid.innerText()).toContain('Mon');
            expect(await grid.locator('.r-week-cell').first().getAttribute('title')).toMatch(/^Mon 12 AM–1 AM: /);
        } finally {
            await r.close();
        }
    });

    it('escapes hostile place names in the coverers table', async () => {
        const data = milano();
        let n = 0;
        const places = data.places.map((p) =>
            p.category === 'Farmacia' && n < 3
                ? { ...p, name: [HOSTILE.img, HOSTILE.script, HOSTILE.placeholder][n++]! }
                : p,
        );
        const { r } = await weekReport({ ...data, places });
        try {
            expect(r.pageErrors).toEqual([]);
            expect(r.dialogs).toEqual([]);
            expect(await r.page.locator('img[src="x"]').count()).toBe(0);
            const text = await r.page.locator('body').innerText();
            expect(text).toContain(HOSTILE.placeholder);
        } finally {
            await r.close();
        }
    });
});
