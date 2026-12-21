import { afterAll, describe, expect, it } from 'vitest';
import { milano, newYork } from '../../modules/helpers.js';
import { composeWith, metaFor, render, RICH_LAYOUT_IT, SIMPLE_LAYOUT_EN } from '../helpers.js';
import { closeBrowser, openReport } from './helpers.js';

afterAll(closeBrowser);

const column = (page: import('playwright').Page, index: number) =>
    page.$$eval(`.r-table tbody tr td:nth-child(${index})`, (cells) => cells.map((c) => c.textContent ?? ''));

describe('numbers in the page (US2)', () => {
    it('Italian Milan page: decimal comma and thousands dot in KPIs and cells', async () => {
        const mi = milano();
        const report = await render(await composeWith(mi, { layout: RICH_LAYOUT_IT, question: 'lead' }), metaFor(mi));
        const r = await openReport(report.html);
        const ratings = await column(r.page, 5);
        expect(ratings.filter((t) => t !== '—').every((t) => /^\d,\d$/.test(t))).toBe(true);
        const reviews = await column(r.page, 4);
        expect(reviews.some((t) => /^\d{1,3}\.\d{3}$/.test(t))).toBe(true);
        expect(await r.page.innerText('.r-text-large-heavy >> nth=2')).toMatch(/^\d+\s?%$/);
        await r.close();
    });

    it('English New York page: decimal point and thousands comma', async () => {
        const ny = newYork();
        const report = await render(await composeWith(ny, { layout: SIMPLE_LAYOUT_EN }), metaFor(ny, 'New York'));
        const r = await openReport(report.html);
        const ratings = await column(r.page, 3);
        expect(ratings.filter((t) => t !== '—').every((t) => /^\d\.\d$/.test(t))).toBe(true);
        const reviews = await column(r.page, 2);
        expect(reviews.some((t) => /^\d{1,3},\d{3}$/.test(t))).toBe(true);
        await r.close();
    });

    it('sorts on the raw value with missing values last (FR-020)', async () => {
        const ny = newYork();
        const report = await render(await composeWith(ny, { layout: SIMPLE_LAYOUT_EN }), metaFor(ny, 'New York'));
        const r = await openReport(report.html);
        const header = r.page.locator('.r-table th button', { hasText: 'Rating' });
        await header.click(); // numeric: descending first
        let ratings = (await column(r.page, 3)).map((t) => (t === '—' ? null : Number(t)));
        const present = ratings.filter((v): v is number => v !== null);
        expect(present).toEqual([...present].sort((a, b) => b - a));
        await header.click(); // ascending
        ratings = (await column(r.page, 3)).map((t) => (t === '—' ? null : Number(t)));
        const asc = ratings.filter((v): v is number => v !== null);
        expect(asc).toEqual([...asc].sort((a, b) => a - b));
        const firstMissing = ratings.indexOf(null);
        if (firstMissing >= 0) expect(ratings.slice(firstMissing).every((v) => v === null)).toBe(true);
        // reviews with thousands: 1,234 must sort above 999
        await r.page.locator('.r-table th button', { hasText: 'Reviews' }).click();
        const reviews = (await column(r.page, 2)).filter((t) => t !== '—').map((t) => Number(t.replace(/,/g, '')));
        expect(reviews).toEqual([...reviews].sort((a, b) => b - a));
        await r.close();
    });
});
