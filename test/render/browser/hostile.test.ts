import { afterAll, describe, expect, it } from 'vitest';
import { composeWith, metaFor, render } from '../helpers.js';
import { HOSTILE, HOSTILE_LAYOUT, HOSTILE_NAMES, hostileData } from '../hostile.js';
import { closeBrowser, openReport } from './helpers.js';

afterAll(closeBrowser);

describe('hostile scraped text cannot attack the reader (US3, SC-002)', () => {
    it('shows hostile values as text, runs nothing, links only http/https', async () => {
        const data = hostileData();
        const report = await render(await composeWith(data, { layout: HOSTILE_LAYOUT }), metaFor(data));
        const r = await openReport(report.html);
        const { page } = r;

        expect(r.dialogs).toEqual([]);
        expect(r.pageErrors).toEqual([]);
        expect(r.requests).toEqual([]);
        // no element injected by data or generated text
        expect(await page.locator('#report img, #report image, #report script, #report b, #report i').count()).toBe(0);

        // names verbatim in the table cells (title attribute holds the full text)
        const titles = await page.$$eval('.r-table td', (cells) => cells.map((c) => c.getAttribute('title') ?? ''));
        for (const name of HOSTILE_NAMES) expect(titles).toContain(name);
        expect(await page.innerText('.r-card-header')).toContain('Hostile <i>header</i>');

        // links: only http(s), new tab, no opener, no referrer
        const links = await page.$$eval('#report a', (as) =>
            as.map((a) => ({ href: a.getAttribute('href'), target: a.target, rel: a.rel })),
        );
        expect(links.length).toBeGreaterThan(0);
        for (const link of links) {
            expect(link.href).toMatch(/^https?:\/\//);
            expect(link.target).toBe('_blank');
            expect(link.rel).toBe('noopener noreferrer nofollow');
        }
        expect(links.map((l) => l.href)).toContain('https://good.example/path');
        expect(links.map((l) => l.href)).toContain(HOSTILE.okUrl);
        const text = await page.innerText('body');
        expect(text).toContain(HOSTILE.jsUrl);
        expect(text).toContain('[bad](javascript:alert(y))');
        expect(text).toContain('![img](http://evil.example/x.png)');
        // a bar label with markup stays text
        expect(await page.locator('.r-hbar-label', { hasText: '<b onmouseover' }).count()).toBe(1);
        await r.close();
    });
});
