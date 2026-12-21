/**
 * Example reports for the public README (spec 010, research R8, task T032). Paid (about 0.01 USD) and public: run only
 * with the owner's ok.
 *
 *   NODE_USE_ENV_PROXY=1 npx tsx scripts/publish-examples.ts --confirm-paid-run [--skip-push]
 *
 * Runs the private actor of the APIFY_TOKEN account in dataset mode on the two project fixtures (public Google Maps
 * data), one question in Italian and one in English; copies each report.html and a PNG of its top part into the named
 * key-value store `gmaps-report-examples`, readable by anyone with the link; prints the URLs for the README.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ApifyClient } from 'apify-client';
import { chromium } from 'playwright';

const ACTOR_NAME = 'google-maps-market-report';
const STORE_NAME = 'gmaps-report-examples';
const FIXTURES = {
    milano: { name: 'gmaps-report-fixture-milano', file: 'milano-ristoranti-farmacie' },
    newYork: { name: 'gmaps-report-fixture-new-york', file: 'new-york-restaurants' },
} as const;

export const EXAMPLES = [
    { key: 'example-milano-it', fixture: 'milano', question: 'Dove conviene aprire una nuova farmacia?' },
    {
        key: 'example-new-york-en',
        fixture: 'newYork',
        question: 'Which restaurants should I contact first to sell them a new website?',
    },
] as const;

/** Apify serves HTML records with a script before the doctype; the screenshot is taken on the report itself. */
export function reportHtml(raw: string): string {
    const at = raw.search(/<!doctype html>/i);
    return at > 0 ? raw.slice(at) : raw;
}

async function main(argv: string[]): Promise<number> {
    if (!argv.includes('--confirm-paid-run')) {
        console.error('Paid and public: run only with the ok of the owner, with --confirm-paid-run.');
        return 2;
    }
    const token = process.env.APIFY_TOKEN;
    if (!token) {
        console.error('Set APIFY_TOKEN.');
        return 2;
    }
    const client = new ApifyClient({ token });
    const me = await client.user('me').get();
    if (!me?.username) throw new Error('Cannot read the account of APIFY_TOKEN.');
    const actorId = `${me.username}/${ACTOR_NAME}`;
    if (!argv.includes('--skip-push')) {
        execFileSync('npx', ['-y', 'apify-cli@latest', 'push', '--force'], {
            stdio: 'inherit',
            env: { ...process.env, APIFY_TOKEN: token },
        });
    }

    const store = await client.keyValueStores().getOrCreate(STORE_NAME);
    await client.keyValueStore(store.id).update({ generalAccess: 'ANYONE_WITH_ID_CAN_READ' });
    const dir = mkdtempSync(join(tmpdir(), 'examples-'));
    const browser = await chromium.launch();
    try {
        for (const example of EXAMPLES) {
            const fixture = FIXTURES[example.fixture];
            const dataset = await client.datasets().getOrCreate(fixture.name);
            if (dataset.itemCount === 0) {
                const rows = JSON.parse(
                    readFileSync(new URL(`../test/fixtures/${fixture.file}.json`, import.meta.url), 'utf8'),
                ) as Record<string, unknown>[];
                await client.dataset(dataset.id).pushItems(rows);
            }
            console.log(`Run ${example.key}…`);
            const run = await client
                .actor(actorId)
                .call(
                    { datasetId: dataset.id, question: example.question, maxPlaces: 100 },
                    { memory: 1024, log: null },
                );
            if (run.status !== 'SUCCEEDED') throw new Error(`Run ${run.id} ended ${run.status}`);
            const record = await client.keyValueStore(run.defaultKeyValueStoreId).getRecord('report.html');
            const html = reportHtml(
                Buffer.isBuffer(record?.value) ? record.value.toString('utf8') : String(record?.value ?? ''),
            );
            if (!html.includes('<html')) throw new Error(`No report in run ${run.id}`);
            const file = join(dir, `${example.key}.html`);
            writeFileSync(file, html);

            const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 2 });
            await page.goto(`file://${file}`);
            await page.waitForTimeout(1500);
            const png = await page.screenshot({ type: 'png' });
            await page.close();

            await client
                .keyValueStore(store.id)
                .setRecord({ key: `${example.key}.html`, value: html, contentType: 'text/html; charset=utf-8' });
            await client
                .keyValueStore(store.id)
                .setRecord({ key: `${example.key}.png`, value: png, contentType: 'image/png' });
            const base = `https://api.apify.com/v2/key-value-stores/${store.id}/records/${example.key}`;
            console.log(`${example.key}: run ${run.id}, ${(await client.run(run.id).get())?.usageTotalUsd ?? 0} $`);
            console.log(`  ${base}.html`);
            console.log(`  ${base}.png`);
        }
    } finally {
        await browser.close();
    }
    return 0;
}

if (process.argv[1]?.endsWith('publish-examples.ts')) {
    process.exitCode = await main(process.argv.slice(2));
}
