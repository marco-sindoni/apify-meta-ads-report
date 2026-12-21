/** The drawn OpenFreeMap street map in the browser (spec 014 US1, US4, SC-006, SC-007). */
import { afterAll, describe, expect, it } from 'vitest';
import { OPENFREEMAP_TILEJSON_URL } from '../../../src/render/map/openfreemap.js';
import { milano, newYork } from '../../modules/helpers.js';
import { composeWith, metaFor, render } from '../helpers.js';
import { fakeMapDeps } from '../map/fakes.js';
import { writeTile } from '../map/mvt.js';
import { closeBrowser, openReport } from './helpers.js';

afterAll(closeBrowser);

const ZONES_EN = `root = Stack([head, zoneCard])
head = CardHeader("Where to open a steak house")
w = Query("get_report_data", {key: "density.zones"}, [])
zoneCard = Card([CardHeader("All zones"), ZoneMap(w, "score")])`;

const svgOf = (href: string) => Buffer.from(href.slice(href.indexOf(',') + 1), 'base64').toString('utf8');

describe('street map drawn from OpenFreeMap tiles', () => {
    it('zone map (New York, English): cells over one vector background, English attribution, vector at 2×', async () => {
        const ny = newYork();
        const composition = await composeWith(ny, {
            layout: ZONES_EN,
            question: 'where to open a steak house',
            language: 'en',
            runs: [{ module: 'density', params: { categories: ['Steak house'] } }],
        });
        const report = await render(composition, metaFor(ny, 'New York'), { map: fakeMapDeps() });
        expect(report.basemap).toEqual({ kind: 'tiles' });
        const r = await openReport(report.html);
        try {
            const map = r.page.locator('.r-map').first();
            await map.scrollIntoViewIfNeeded();
            expect(await map.locator('svg image').count()).toBe(1);
            expect(await map.locator('rect.r-zone').count()).toBeGreaterThan(0);
            expect(await map.locator('.r-map-attribution').textContent()).toBe(
                'OpenFreeMap © OpenMapTiles · Data from OpenStreetMap',
            );
            expect(await map.innerText()).not.toContain('Street map not available');
            // Cells are drawn after (above) the background.
            const order = await map.locator('svg').evaluate((svg) => {
                const all = [...svg.querySelectorAll('image, rect.r-zone')];
                return all.map((e) => e.tagName.toLowerCase());
            });
            expect(order[0]).toBe('image');
            await map.getByRole('button', { name: 'Zoom in' }).click();
            await map.getByRole('button', { name: 'Zoom in' }).click();
            const href = (await map.locator('svg image').getAttribute('href')) ?? '';
            expect(href.startsWith('data:image/svg+xml;base64,')).toBe(true);
            expect(r.requests).toEqual([]);
            expect(r.pageErrors).toEqual([]);
            expect(r.consoleErrors).toEqual([]);
        } finally {
            await r.close();
        }
    });

    it('hostile names in the tiles run nothing and add nothing to the page (US4, SC-006)', async () => {
        const mi = milano();
        const hostileNames = [
            '<img src=x onerror=alert(1)>',
            '</svg><script>alert(2)</script>',
            '"><svg onload=alert(3)>',
        ];
        const tile = writeTile({
            place: hostileNames.map((name, i) => ({
                type: 'point' as const,
                properties: { class: 'city', name },
                geometry: [[[2048, 800 + i * 1200]]],
            })),
        });
        const base = fakeMapDeps();
        const map = fakeMapDeps({
            fetch: (url, signal) =>
                url === OPENFREEMAP_TILEJSON_URL ? base.fetch(url, signal) : Promise.resolve(tile),
        });
        const composition = await composeWith(mi, {
            layout: `root = Stack([c])
q = Query("get_report_data", {key: "leads.all"}, [])
c = Card([CardHeader("Dove sono"), PlaceMap(q, "Lead")])`,
            question: 'chi contattare',
        });
        const report = await render(composition, metaFor(mi), { map });
        expect(report.basemap).toEqual({ kind: 'tiles' });
        const r = await openReport(report.html);
        try {
            await r.page.waitForTimeout(300);
            expect(r.dialogs).toEqual([]);
            expect(r.pageErrors).toEqual([]);
            expect(r.requests).toEqual([]);
            expect(await r.page.locator('#report script, #report img, #report svg svg').count()).toBe(0);
            expect(await r.page.locator('#report image').count()).toBe(1);
            const svg = svgOf((await r.page.locator('#report image').getAttribute('href')) ?? '');
            expect(svg).toContain('&lt;img src=x onerror=alert(1)&gt;');
            expect(svg).not.toMatch(/<script|<img|<svg[^>]*onload/);
        } finally {
            await r.close();
        }
    });
});
