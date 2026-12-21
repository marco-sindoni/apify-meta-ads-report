/**
 * Real runs on the Apify platform (spec 001 T033-T034). PAID: builds the private actor on the account of APIFY_TOKEN,
 * runs the questions of real-questions.ts on the fixture uploaded as datasets (LLM and compute only) and the two
 * searches through the scraper, then writes docs/run-reali.md. The whole project has a spending cap: docs/spese.md.
 *
 *   NODE_USE_ENV_PROXY=1 npx tsx scripts/real-runs.ts --confirm-paid-run [--skip-push] [--diagnostics] [n | S1 | S2 ...]
 *
 * With some labels only, the results go to out/real-runs.md. Reports, summaries and rejected layouts are saved in
 * out/real-runs/. --diagnostics turns REPORT_LAYOUT_DIAGNOSTICS on for these runs and off again at the end.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { ApifyClient } from 'apify-client';
import { LAYOUT_DIAGNOSTICS_ENV, LAYOUT_REJECTED_KEY } from '../src/compose/diagnostics.js';
import { QUESTIONS, SEARCHES, type CaseName, type SummaryView } from './real-questions.js';

const ACTOR_NAME = 'meta-ads-competitor-report';
const ACTOR_VERSION = '0.1';
const RUN_OPTIONS = { memory: 1024, runTimeoutSecs: 1800 };
const OUT = 'out/real-runs';

/** JSON data of the first log line whose message is `message` (Apify log: `<time> INFO  <message> {json}`). */
export function logData(log: string, message: string): Record<string, unknown> | undefined {
    for (const line of log.split('\n')) {
        const at = line.indexOf(`${message} {`);
        if (at < 0) continue;
        try {
            return JSON.parse(line.slice(at + message.length + 1)) as Record<string, unknown>;
        } catch {
            continue;
        }
    }
    return undefined;
}

/** Rows of each case, cut from the committed fixture by input URL. */
export function caseRows(rows: readonly Record<string, unknown>[], name: CaseName): Record<string, unknown>[] {
    return rows.filter((r) => {
        const url = String(r.url ?? r.inputUrl ?? '');
        return name === 'gymshark' ? /facebook\.com\/(Gymshark|allbirds)$/i.test(url) : url.includes('/ads/library/');
    });
}

export interface RealRunOutcome {
    label: string;
    question: string;
    expected: string;
    /** Undefined for the searches, judged by `status`. */
    asExpected?: boolean;
    status: string;
    modules: string;
    layout: string;
    llmCalls: number;
    inputTokens: number;
    outputTokens: number;
    llmCostUsd: number;
    runCostUsd: number;
    scraperCostUsd: number;
    ads: number;
    durationSecs: number;
    memMaxMb: number;
}

const usd = (n: number) => `${n.toFixed(4)} $`;

/** Markdown of the results, in Italian. */
export function resultsMarkdown(rows: readonly RealRunOutcome[], date: string): string {
    const judged = rows.filter((r) => r.asExpected !== undefined);
    const ok = judged.filter((r) => r.asExpected).length;
    const own = judged.filter((r) => r.layout.startsWith('llm')).length;
    const total = rows.reduce((s, r) => s + r.llmCostUsd + r.runCostUsd + r.scraperCostUsd, 0);
    const maxLlm = Math.max(0, ...rows.map((r) => r.llmCostUsd));
    return [
        '# Run reali sulla piattaforma Apify',
        '',
        `Data: ${date}. Actor privato, memoria ${RUN_OPTIONS.memory} MB, scritto da \`scripts/real-runs.ts\`.`,
        '',
        '| Run | Domanda | Attesa | Esito | Moduli | Impaginazione | Annunci | Chiamate LLM | Token (in/out) | LLM | Run | Scraper | Durata | Memoria max |',
        '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|',
        ...rows.map(
            (r) =>
                `| ${r.label} | ${r.question} | ${r.expected} | ${r.asExpected === undefined ? r.status : r.asExpected ? '✅' : '❌'} | ${r.modules} | ` +
                `${r.layout} | ${r.ads} | ${r.llmCalls} | ${r.inputTokens}/${r.outputTokens} | ${usd(r.llmCostUsd)} | ${usd(r.runCostUsd)} | ` +
                `${usd(r.scraperCostUsd)} | ${r.durationSecs} s | ${r.memMaxMb} MB |`,
        ),
        '',
        `- Scelte attese: ${ok} su ${judged.length}`,
        `- Impaginazioni scritte dall'AI (senza riserva): ${own} su ${judged.length}`,
        `- Costo LLM massimo: ${usd(maxLlm)} per report`,
        `- Costo totale: ${usd(total)}`,
        '',
    ].join('\n');
}

async function main(argv: string[]): Promise<number> {
    const token = process.env.APIFY_TOKEN;
    if (!argv.includes('--confirm-paid-run') || !token) {
        console.error('Paid runs: needs --confirm-paid-run and APIFY_TOKEN. Check the cap in docs/spese.md first.');
        return 2;
    }
    const client = new ApifyClient({ token });
    const me = await client.user('me').get();
    if (!me?.username) throw new Error('APIFY_TOKEN has no user');
    const actor = client.actor(`${me.username}/${ACTOR_NAME}`);
    if (!argv.includes('--skip-push')) {
        execFileSync('npx', ['-y', 'apify-cli@latest', 'push', '--force'], { stdio: 'inherit' });
    }
    const diagnostics = argv.includes('--diagnostics');
    const version = actor.version(ACTOR_VERSION);
    // Environment variables of a version reach the runs only after a new build.
    const setDiagnostics = async (on: boolean) => {
        await version
            .envVar(LAYOUT_DIAGNOSTICS_ENV)
            .delete()
            .catch(() => undefined);
        if (on) await version.envVars().create({ name: LAYOUT_DIAGNOSTICS_ENV, value: 'on' });
        const build = await client.build((await actor.build(ACTOR_VERSION, { tag: 'latest' })).id).waitForFinish();
        if (build.status !== 'SUCCEEDED') throw new Error(`Build ${build.id} ended ${build.status}`);
    };
    if (diagnostics) await setDiagnostics(true);

    const fixture = JSON.parse(readFileSync('test/fixtures/ads-curious-coder.json', 'utf8')) as Record<
        string,
        unknown
    >[];
    const datasetIds = {} as Record<CaseName, string>;
    for (const name of ['gymshark', 'mattress'] as const) {
        const dataset = await client.datasets().getOrCreate(`meta-ads-report-fixture-${name}`);
        if (!dataset.itemCount) await client.dataset(dataset.id).pushItems(caseRows(fixture, name));
        datasetIds[name] = dataset.id;
    }

    const picked = argv.filter((a) => /^(\d+|S\d+)$/.test(a));
    const jobs = [
        ...QUESTIONS.map((q, i) => ({
            label: `${i + 1}`,
            input: { datasetId: datasetIds[q.data], question: q.question, reportLanguage: q.language } as Record<
                string,
                unknown
            >,
            q,
        })),
        ...SEARCHES.map((s) => ({ ...s, q: undefined })),
    ].filter((j) => picked.length === 0 || picked.includes(j.label.split(' ')[0]!));

    mkdirSync(OUT, { recursive: true });
    const results: RealRunOutcome[] = [];
    try {
        for (const { label, input, q } of jobs) {
            const id = label.split(' ')[0]!;
            const run = await actor.call(input, { ...RUN_OPTIONS, log: null });
            const full = await client.run(run.id).get();
            const log = (await client.log(run.id).get()) ?? '';
            const { items } = await client.dataset(run.defaultDatasetId).listItems({ limit: 1 });
            const summary = (items[0] ?? { modules: [], layout: '-', notes: [] }) as unknown as SummaryView & {
                adsAnalyzed?: number;
            };
            const store = client.keyValueStore(run.defaultKeyValueStoreId);
            const report = await store.getRecord('report.html');
            if (report) writeFileSync(`${OUT}/${id}.html`, String(report.value));
            writeFileSync(`${OUT}/${id}.json`, JSON.stringify(summary, null, 2));
            writeFileSync(`${OUT}/${id}.log`, log);
            const rejected = await store.getRecord(LAYOUT_REJECTED_KEY);
            if (rejected) writeFileSync(`${OUT}/${id}-rejected.json`, JSON.stringify(rejected.value, null, 2));

            const composition = logData(log, 'Composition summary') ?? {};
            const scraperRunId = logData(log, 'Data acquired')?.scraperRunId;
            // The usage of a run is final some seconds after its end.
            if (typeof scraperRunId === 'string') await new Promise((done) => setTimeout(done, 20_000));
            const scraper = typeof scraperRunId === 'string' ? await client.run(scraperRunId).get() : undefined;
            const stats = (full?.stats ?? {}) as { durationMillis?: number; memMaxBytes?: number };
            const selection = String((composition.origin as { selection?: string } | undefined)?.selection ?? '');
            const outcome: RealRunOutcome = {
                label,
                question: q?.question ?? String(input.question ?? 'nessuna domanda'),
                expected: q?.expected ?? 'run riuscita',
                ...(q ? { asExpected: run.status === 'SUCCEEDED' && q.check(summary, selection) } : {}),
                status: run.status,
                modules: summary.modules.map((m) => m.module).join(', ') || '–',
                layout: summary.layout,
                llmCalls: Number(composition.calls ?? 0),
                inputTokens: Number(composition.inputTokens ?? 0),
                outputTokens: Number(composition.outputTokens ?? 0),
                llmCostUsd: Number(composition.cost ?? 0),
                runCostUsd: full?.usageTotalUsd ?? 0,
                scraperCostUsd: scraper?.usageTotalUsd ?? 0,
                ads: summary.adsAnalyzed ?? 0,
                durationSecs: Math.round((stats.durationMillis ?? 0) / 1000),
                memMaxMb: Math.round((stats.memMaxBytes ?? 0) / 1024 / 1024),
            };
            results.push(outcome);
            console.log(
                `${label}: ${outcome.status}, ${outcome.asExpected ?? '-'}, ${outcome.modules}, ${outcome.layout}`,
            );
        }
    } finally {
        if (diagnostics) await setDiagnostics(false);
        const markdown = resultsMarkdown(results, new Date().toISOString().slice(0, 10));
        writeFileSync(picked.length === 0 ? 'docs/run-reali.md' : 'out/real-runs.md', markdown);
        console.log(markdown);
    }
    return 0;
}

if (process.argv[1]?.endsWith('real-runs.ts')) {
    process.exitCode = await main(process.argv.slice(2));
}
