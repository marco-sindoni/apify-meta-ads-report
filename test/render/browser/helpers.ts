import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';

let browser: Browser | undefined;

export async function getBrowser(): Promise<Browser> {
    browser ??= await chromium.launch();
    return browser;
}

export async function closeBrowser(): Promise<void> {
    await browser?.close();
    browser = undefined;
}

export interface OpenedReport {
    page: Page;
    requests: string[];
    consoleErrors: string[];
    dialogs: string[];
    pageErrors: string[];
    close(): Promise<void>;
}

const dir = mkdtempSync(join(tmpdir(), 'report-'));
let n = 0;

/**
 * Opens a generated report from a file in Chromium with every network request blocked and counted
 * (research R11). The file itself is the only allowed load.
 */
export async function openReport(
    html: string,
    options: { width?: number; height?: number; ready?: string } = {},
): Promise<OpenedReport> {
    const file = join(dir, `report-${++n}.html`);
    writeFileSync(file, html);
    const context = await (
        await getBrowser()
    ).newContext({
        viewport: { width: options.width ?? 1280, height: options.height ?? 900 },
        deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    const fileUrl = `file://${file}`;
    const requests: string[] = [];
    const consoleErrors: string[] = [];
    const dialogs: string[] = [];
    const pageErrors: string[] = [];
    await page.route('**/*', (route) => {
        const url = route.request().url();
        if (url === fileUrl) return route.continue();
        requests.push(url);
        return route.abort();
    });
    page.on('console', (m) => {
        if (m.type() === 'error') consoleErrors.push(m.text());
    });
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('dialog', (d) => {
        dialogs.push(d.message());
        void d.dismiss();
    });
    await page.goto(fileUrl);
    await page.waitForSelector(options.ready ?? '.r-page');
    await page.waitForTimeout(150);
    return { page, requests, consoleErrors, dialogs, pageErrors, close: () => context.close() };
}

/** The report inside a sandboxed iframe, like the Apify console Output tab (US1.3). */
export async function openInIframe(html: string): Promise<OpenedReport & { frameText(): Promise<string> }> {
    const name = `report-${++n}.html`;
    writeFileSync(join(dir, name), html);
    const hostFile = join(dir, `host-${n}.html`);
    writeFileSync(
        hostFile,
        `<!DOCTYPE html><html><body style="margin:0"><iframe id="f" sandbox="allow-scripts" src="${name}" style="width:700px;height:800px;border:0"></iframe></body></html>`,
    );
    const context = await (await getBrowser()).newContext({ viewport: { width: 800, height: 900 } });
    const page = await context.newPage();
    const allowed = new Set([`file://${hostFile}`, `file://${join(dir, name)}`]);
    const requests: string[] = [];
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    await page.route('**/*', (route) => {
        const url = route.request().url();
        if (allowed.has(url)) return route.continue();
        requests.push(url);
        return route.abort();
    });
    page.on('console', (m) => {
        if (m.type() === 'error') consoleErrors.push(m.text());
    });
    page.on('pageerror', (e) => pageErrors.push(e.message));
    await page.goto(`file://${hostFile}`);
    const frame = page.frameLocator('#f');
    await frame.locator('.r-page').waitFor();
    return {
        page,
        requests,
        consoleErrors,
        dialogs: [],
        pageErrors,
        close: () => context.close(),
        frameText: () => frame.locator('body').innerText(),
    };
}
