/** The business report page on a phone (spec 015 SC-003). */
import { afterAll, describe, expect, it } from 'vitest';
import { renderReportHtml } from '../../../scripts/business-report/html.js';
import { closeBrowser, openReport } from '../../render/browser/helpers.js';
import { reportFor } from '../business-report/helpers.js';

afterAll(closeBrowser);

describe('business report on a phone', () => {
    it('has no horizontal scroll and shows the key numbers in the first screen', async () => {
        const html = renderReportHtml(await reportFor(['--from', '2027-01']));
        const r = await openReport(html, { width: 390, height: 844, ready: '#numeri-chiave' });
        try {
            const scroll = await r.page
                .locator('html')
                .evaluate((el) => ({ width: el.scrollWidth, client: el.clientWidth }));
            const tiles = await r.page.locator('#numeri-chiave').boundingBox();
            expect(scroll.width).toBeLessThanOrEqual(scroll.client);
            expect(tiles!.y + tiles!.height).toBeLessThanOrEqual(844);
            expect(r.requests).toEqual([]);
            expect(r.pageErrors).toEqual([]);
        } finally {
            await r.close();
        }
    });
});
