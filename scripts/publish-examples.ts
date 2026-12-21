/**
 * Example reports for the public README (spec 001 T035). Paid (about 0.12 USD: one search of three pages, one dataset) and public.
 *
 *   NODE_USE_ENV_PROXY=1 npx tsx scripts/publish-examples.ts --confirm-paid-run [key ...]
 *
 * Runs the actor of the APIFY_TOKEN account (public Ad Library data; the Italian dataset is uploaded by
 * scripts/real-runs.ts);
 * copies each report.html and a PNG of its top part into the named key-value store `meta-ads-report-examples`,
 * readable by anyone with the link; prints the URLs for the README. Run it after scripts/real-runs.ts has built the actor.
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ApifyClient } from 'apify-client';
import { chromium } from 'playwright';

const ACTOR_NAME = 'meta-ads-competitor-report';
const STORE_NAME = 'meta-ads-report-examples';

/** Datasets of the two cases are uploaded by scripts/real-runs.ts. */
export const EXAMPLES = [
    {
        key: 'example-activewear-en',
        input: {
            question:
                'Compare these activewear brands: who keeps ads running the longest, and which offers does each one use?',
            advertisers: [
                'https://www.facebook.com/Gymshark',
                'https://www.facebook.com/vuoriclothing',
                'https://www.facebook.com/lululemon',
            ],
            maxAdsPerAdvertiser: 30,
            reportLanguage: 'en',
        },
    },
    {
        key: 'example-materassi-it',
        dataset: 'meta-ads-report-fixture-mattress',
        input: {
            question: 'Quali sconti e offerte promuovono i marchi di materassi, e a chi?',
            reportLanguage: 'it',
        },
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
    const only = argv.filter((a) => !a.startsWith('--'));
    const client = new ApifyClient({ token });
    const me = await client.user('me').get();
    if (!me?.username) throw new Error('Cannot read the account of APIFY_TOKEN.');
    const actorId = `${me.username}/${ACTOR_NAME}`;
    const store = await client.keyValueStores().getOrCreate(STORE_NAME);
    await client.keyValueStore(store.id).update({ generalAccess: 'ANYONE_WITH_ID_CAN_READ' });
    const dir = mkdtempSync(join(tmpdir(), 'examples-'));
    const browser = await chromium.launch();
    try {
        for (const example of EXAMPLES.filter((e) => only.length === 0 || only.includes(e.key))) {
            const input: Record<string, unknown> = { ...example.input };
            if ('dataset' in example) {
                const dataset = await client.datasets().getOrCreate(example.dataset);
                if (!dataset.itemCount) {
                    throw new Error(`Dataset ${example.dataset} is empty: run scripts/real-runs.ts first`);
                }
                input.datasetId = dataset.id;
            }
            console.log(`Run ${example.key}…`);
            const run = await client.actor(actorId).call(input, { memory: 1024, log: null });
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
