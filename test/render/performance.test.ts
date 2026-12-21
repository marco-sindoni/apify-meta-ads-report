import { statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { curious } from '../modules/helpers.js';
import { composeWith, manyAds, metaFor, render } from './helpers.js';

const MB = 1024 * 1024;
const APP = fileURLToPath(new URL('../../dist/report-app.js', import.meta.url));

describe('size and time', () => {
    it('the page code stays within 1 MB', () => {
        expect(statSync(APP).size).toBeLessThanOrEqual(1 * MB);
    });

    it('120 ads, every module: document under 2 MB', async () => {
        const data = curious('it');
        expect(render(await composeWith(data), metaFor(data)).bytes).toBeLessThan(2 * MB);
    });

    it('2,000 ads, every module: rendered in under 2 s, document under 5 MB', async () => {
        const data = manyAds(2000);
        const composition = await composeWith(data);
        const started = performance.now();
        const report = render(composition, metaFor(data));
        expect(performance.now() - started).toBeLessThan(2000);
        expect(report.bytes).toBeLessThan(5 * MB);
    });
});
