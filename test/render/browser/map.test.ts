import { afterAll, describe, expect, it } from 'vitest';
import { milano } from '../../modules/helpers.js';
import { composeWith, metaFor, render, RICH_LAYOUT_IT } from '../helpers.js';
import { fakeMapDeps } from '../map/fakes.js';
import { closeBrowser, openReport } from './helpers.js';

const mi = milano();

afterAll(closeBrowser);

async function milanReport(withTiles: boolean) {
    const composition = await composeWith(mi, { layout: RICH_LAYOUT_IT, question: 'chi contattare' });
    return render(composition, metaFor(mi), withTiles ? { map: fakeMapDeps() } : {});
}

describe('PlaceMap in the browser (US5)', () => {
    it('shows the drawn street map (one vector image) and the points inside the frame, with no request', async () => {
        const report = await milanReport(true);
        const r = await openReport(report.html);
        try {
            const map = r.page.locator('.r-map').first();
            await map.scrollIntoViewIfNeeded();
            expect(await map.locator('svg image').count()).toBe(1);
            const href = (await map.locator('svg image').getAttribute('href')) ?? '';
            expect(href.startsWith('data:image/svg+xml;base64,')).toBe(true);

            const box = (await map.locator('svg').boundingBox())!;
            const points = await map.locator('.r-map-point circle').evaluateAll((els) =>
                els.map((e) => {
                    const b = e.getBoundingClientRect();
                    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
                }),
            );
            expect(points.length).toBeGreaterThan(0);
            for (const p of points) {
                expect(p.x).toBeGreaterThanOrEqual(box.x - 1);
                expect(p.x).toBeLessThanOrEqual(box.x + box.width + 1);
                expect(p.y).toBeGreaterThanOrEqual(box.y - 1);
                expect(p.y).toBeLessThanOrEqual(box.y + box.height + 1);
            }
            expect(await map.locator('.r-map-hl').count()).toBeGreaterThan(0);
            const hlFill = await map
                .locator('.r-map-hl circle')
                .first()
                .evaluate(
                    (e) =>
                        (globalThis as unknown as { getComputedStyle(el: unknown): { fill: string } }).getComputedStyle(
                            e,
                        ).fill,
                );
            const plain = map.locator('.r-map-point:not(.r-map-hl) circle').first();
            if ((await plain.count()) > 0) {
                expect(
                    await plain.evaluate(
                        (e) =>
                            (
                                globalThis as unknown as { getComputedStyle(el: unknown): { fill: string } }
                            ).getComputedStyle(e).fill,
                    ),
                ).not.toBe(hlFill);
            }
            expect(await map.locator('.r-map-attribution').textContent()).toBe(
                'OpenFreeMap © OpenMapTiles · Dati da OpenStreetMap',
            );
            expect(await map.locator('.r-map-attribution').isVisible()).toBe(true);
            expect(await map.textContent()).not.toContain('Mappa stradale non disponibile');
            expect(r.requests).toEqual([]);
            expect(r.pageErrors).toEqual([]);
            expect(r.consoleErrors).toEqual([]);
        } finally {
            await r.close();
        }
    });

    it('neutral background: plain frame with the fixed text and no attribution', async () => {
        const report = await milanReport(false);
        const r = await openReport(report.html);
        try {
            const map = r.page.locator('.r-map').first();
            expect(await map.locator('svg image').count()).toBe(0);
            expect(await map.locator('.r-map-point').count()).toBeGreaterThan(0);
            expect(await map.textContent()).toContain('Mappa stradale non disponibile: attività su sfondo neutro');
            expect(await map.locator('.r-map-attribution').count()).toBe(0);
            expect(r.requests).toEqual([]);
        } finally {
            await r.close();
        }
    });
});
