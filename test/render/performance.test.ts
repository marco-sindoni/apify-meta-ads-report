import { statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { milano, newYork } from '../modules/helpers.js';
import { composeWith, manyPlaces, metaFor, render, RICH_LAYOUT_IT } from './helpers.js';
import { fakeMapDeps } from './map/fakes.js';

const MB = 1024 * 1024;
const APP = fileURLToPath(new URL('../../dist/report-app.js', import.meta.url));

describe('size and time (SC-004, SC-005)', () => {
    it('the page code stays within 1 MB', () => {
        expect(statSync(APP).size).toBeLessThanOrEqual(1 * MB);
    });

    it('100 places: document under 2 MB', async () => {
        const mi = milano();
        const report = await render(
            await composeWith(mi, { layout: RICH_LAYOUT_IT, question: 'chi contattare' }),
            metaFor(mi),
        );
        expect(report.bytes).toBeLessThan(2 * MB);
    });

    it('100 places with the street map (spec 014 SC-003): Milan and New York under 2 MB, map drawn in under 2 s', async () => {
        const mi = milano();
        const ny = newYork();
        for (const [composition, meta] of [
            [await composeWith(mi, { layout: RICH_LAYOUT_IT, question: 'chi contattare' }), metaFor(mi)],
            [await composeWith(ny), metaFor(ny, 'New York')],
        ] as const) {
            const map = fakeMapDeps();
            const started = performance.now();
            const report = await render(composition, meta, { map });
            expect(performance.now() - started).toBeLessThan(2000);
            expect(report.basemap).toEqual({ kind: 'tiles' });
            expect(map.missing).toEqual([]);
            expect(report.bytes).toBeLessThan(2 * MB);
        }
    });

    it('2,000 places without map: rendered in under 2 s, document under 5 MB', async () => {
        const data = manyPlaces(2000);
        const composition = await composeWith(data, { layout: RICH_LAYOUT_IT, question: 'chi contattare' });
        const started = performance.now();
        const report = await render(composition, metaFor(data));
        const elapsed = performance.now() - started;
        expect(elapsed).toBeLessThan(2000);
        expect(report.bytes).toBeLessThan(5 * MB);
    });
});
