import { afterAll, describe, expect, it } from 'vitest';
import type { AcceptedResult } from '../../../src/data/types.js';
import { ZONE_COLORS } from '../../../src/render/components-spec.js';
import { milanoRows } from '../../data/helpers.js';
import { accepted, milano } from '../../modules/helpers.js';
import { composeWith, metaFor, render } from '../helpers.js';
import { HOSTILE } from '../hostile.js';
import { closeBrowser, openReport } from './helpers.js';

afterAll(closeBrowser);

const ZONE_LAYOUT = `root = Stack([head, rankCard, zoneCard])
head = CardHeader("Dove aprire una farmacia")
z = Query("get_report_data", {key: "density.ranking"}, [])
w = Query("get_report_data", {key: "density.zones"}, [])
rankCard = Card([CardHeader("Zone poco servite"), ZoneMap(z, "score", "Punteggio delle zone")])
zoneCard = Card([CardHeader("Tutte le zone"), ZoneMap(w, "score")])`;

async function zoneReport(data: AcceptedResult, width?: number, layout = ZONE_LAYOUT) {
    const composition = await composeWith(data, {
        layout,
        question: 'dove aprire una farmacia',
        runs: [{ module: 'density', params: { categories: ['Farmacia'] } }],
    });
    const report = await render(composition, metaFor(data));
    return { composition, r: await openReport(report.html, width ? { width, height: 800 } : {}) };
}

describe('ZoneMap in the browser (spec 007, SC-006)', () => {
    it('draws one colored cell per zone with a legend, hatched zones not rated, offline', async () => {
        const data = milano();
        const { composition, r } = await zoneReport(data);
        try {
            expect(r.requests).toEqual([]);
            expect(r.pageErrors).toEqual([]);
            const ranking = composition.store.get('density.ranking') as unknown[];
            const zones = composition.store.get('density.zones') as { score: number | null }[];
            const maps = r.page.locator('.r-map');
            expect(await maps.count()).toBe(2);

            const first = maps.nth(0);
            expect(await first.locator('rect.r-zone').count()).toBe(ranking.length);
            const fills = await first
                .locator('rect.r-zone')
                .evaluateAll((els) => els.map((e) => e.getAttribute('fill')));
            expect(fills.every((f) => ZONE_COLORS.includes(f ?? ''))).toBe(true);
            expect(new Set(fills).size).toBeGreaterThan(1);
            expect(await first.locator('.r-zone-legend-item').count()).toBe(5);
            expect(await first.innerText()).toContain('Punteggio delle zone');
            expect(await first.innerText()).toContain('Mappa stradale non disponibile');

            const second = maps.nth(1);
            expect(await second.locator('rect.r-zone').count()).toBe(zones.length);
            const hatched = await second
                .locator('rect.r-zone')
                .evaluateAll((els) => els.filter((e) => (e.getAttribute('fill') ?? '').startsWith('url(#')).length);
            expect(hatched).toBe(zones.filter((z) => z.score === null).length);
            expect(await second.locator('.r-zone-legend').innerText()).toContain('Non valutata');
        } finally {
            await r.close();
        }
    });

    it('shows name and value on hover and in the caption on tap; zooms like PlaceMap', async () => {
        const { composition, r } = await zoneReport(milano());
        try {
            const top = (composition.store.get('density.ranking') as { label: string; score: number }[])[0]!;
            const map = r.page.locator('.r-map').first();
            const titles = await map.locator('rect.r-zone title').allTextContents();
            expect(titles).toContain(`${top.label}: ${top.score}`);
            const index = titles.indexOf(`${top.label}: ${top.score}`);
            await map.locator('rect.r-zone').nth(index).click({ force: true });
            expect(await map.locator('.r-map-selected').innerText()).toBe(`${top.label}: ${top.score}`);
            expect(await map.locator('rect.r-zone-selected').count()).toBe(1);

            const before = await map.locator('svg').getAttribute('viewBox');
            await map.getByRole('button', { name: 'Ingrandisci' }).click();
            expect(await map.locator('svg').getAttribute('viewBox')).not.toBe(before);
        } finally {
            await r.close();
        }
    });

    it('keeps the legend readable on a phone', async () => {
        const { r } = await zoneReport(milano(), 390);
        try {
            const legend = r.page.locator('.r-zone-legend').first();
            await legend.scrollIntoViewIfNeeded();
            const box = (await legend.boundingBox())!;
            expect(box.x).toBeGreaterThanOrEqual(0);
            expect(box.x + box.width).toBeLessThanOrEqual(390);
            const size = await legend.evaluate(
                (e) =>
                    (globalThis as unknown as { getComputedStyle(el: unknown): { fontSize: string } }).getComputedStyle(
                        e,
                    ).fontSize,
            );
            expect(parseFloat(size)).toBeGreaterThanOrEqual(12);
        } finally {
            await r.close();
        }
    });

    it('shows hostile postal codes and neighborhoods as text, never as markup', async () => {
        const rows = milanoRows().map((row) => ({ ...row, postalCode: HOSTILE.img, neighborhood: HOSTILE.script }));
        const { r } = await zoneReport(accepted(rows));
        try {
            expect(r.dialogs).toEqual([]);
            expect(r.pageErrors).toEqual([]);
            expect(await r.page.locator('#report img, #report script').count()).toBe(0);
            const titles = await r.page.locator('rect.r-zone title').allTextContents();
            expect(titles.some((t) => t.includes(HOSTILE.img) && t.includes(HOSTILE.script))).toBe(true);
        } finally {
            await r.close();
        }
    });

    it('gives whole-number values one legend entry each (no overlapping "2 – 2")', async () => {
        const layout = `root = Stack([card])
w = Query("get_report_data", {key: "density.zones"}, [])
card = Card([CardHeader("Farmacie per zona"), ZoneMap(w, "offer")])`;
        const { composition, r } = await zoneReport(milano(), undefined, layout);
        try {
            const offers = (composition.store.get('density.zones') as { offer: number }[]).map((z) => z.offer);
            const max = Math.max(...offers);
            expect(Math.min(...offers)).toBe(0);
            const step = Math.ceil((max + 1) / ZONE_COLORS.length);
            const expected = Array.from({ length: Math.ceil((max + 1) / step) }, (_, k) => {
                const to = Math.min(max, k * step + step - 1);
                return k * step === to ? String(to) : `${k * step} – ${to}`;
            });
            const items = await r.page.locator('.r-zone-legend-item').allInnerTexts();
            expect(items.map((t) => t.trim())).toEqual(expected);
        } finally {
            await r.close();
        }
    });
});
