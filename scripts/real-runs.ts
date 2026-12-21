/**
 * First real runs on the Apify platform (spec 006, US5; research R8). PAID: builds the private actor on the account of
 * APIFY_TOKEN, runs the questions of the real-LLM test (spec 004 SC-005, 20 with specs 007, 008 and 009) in dataset mode on the two fixtures
 * uploaded as datasets, plus one small search, and writes docs/run-reali.md. Run only with Marco's ok.
 *
 *   NODE_USE_ENV_PROXY=1 npx tsx scripts/real-runs.ts --confirm-paid-run [--skip-push] [questionNumber ...]
 *
 * Question numbers start at 1; number QUESTIONS.length + 1 is the paid search (scraper cost), which a full run includes.
 * A run of some questions only writes docs/run-reali-<date>-domande-<numbers>.md and keeps docs/run-reali.md.
 *
 * Needs api.apify.com reachable and APIFY_TOKEN. Writes the raw results to out/real-runs.json too.
 *
 * --layout-diagnostics (spec 012): sets REPORT_LAYOUT_DIAGNOSTICS=on on the private actor version and rebuilds, saves
 * the rejected layout answers of every run (record LAYOUT_REJECTED) to test/fixtures/layout-rejected/, then removes
 * the variable and rebuilds. Only on the project fixtures: the answers are texts written on our own data.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { ApifyClient } from 'apify-client';
import { LAYOUT_DIAGNOSTICS_ENV, LAYOUT_REJECTED_KEY } from '../src/compose/diagnostics.js';
import { PRIMARY_MODEL } from '../src/compose/llm/pricing.js';
import { QUESTIONS } from './compose-eval.js';

process.env.DO_NOT_TRACK = '1';
process.env.OPENUI_TELEMETRY_DISABLED = '1';

const ACTOR_NAME = 'google-maps-market-report';
const FIXTURE_DATASETS = {
    milano: { name: 'gmaps-report-fixture-milano', file: 'milano-ristoranti-farmacie' },
    newYork: { name: 'gmaps-report-fixture-new-york', file: 'new-york-restaurants' },
} as const;
const ACTOR_VERSION = '0.1';
const CORPUS_DIR = 'test/fixtures/layout-rejected';
const SEARCH = { searchTerms: ['pizza'], location: 'Bergamo, Italy', maxPlaces: 20 };
const RUN_OPTIONS = { memory: 1024, timeout: 1800 };

/** What the actor logged in the `Composition summary` line (src/pipeline.ts). */
export interface CompositionLog {
    runs: { runId: string; module: string; source: string }[];
    origin: { selection: string; layout: string };
    notes: string[];
    calls: number;
    inputTokens: number;
    outputTokens: number;
    cost: number;
}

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

/** JSON data of every log line whose message is `message`. */
export function logDataAll(log: string, message: string): Record<string, unknown>[] {
    const found: Record<string, unknown>[] = [];
    for (const line of log.split('\n')) {
        const at = line.indexOf(`${message} {`);
        if (at < 0) continue;
        try {
            found.push(JSON.parse(line.slice(at + message.length + 1)) as Record<string, unknown>);
        } catch {
            continue;
        }
    }
    return found;
}

/** Choice calls (spec 011: steps select and params) sent, and how many the primary model answered (SC-001). */
export function choiceStats(log: string): { calls: number; byPrimary: number } {
    const calls = logDataAll(log, 'LLM call').filter(
        (c) => (c.step === 'select' || c.step === 'params') && c.outcome !== 'skipped-too-large',
    );
    const byPrimary = calls.filter((c) => typeof c.model === 'string' && c.model.startsWith(PRIMARY_MODEL)).length;
    return { calls: calls.length, byPrimary };
}

/** Seconds of the compose stage, from the `Run output saved` line (src/pipeline.ts). */
export function composeSecs(log: string): number {
    const line = log.split('\n').find((l) => l.includes('Run output saved'));
    const at = line?.indexOf(' {"events"') ?? -1;
    if (!line || at < 0) return 0;
    try {
        const data = JSON.parse(line.slice(at + 1)) as { timingsMs?: { compose?: number } };
        return Math.round((data.timingsMs?.compose ?? 0) / 100) / 10;
    } catch {
        return 0;
    }
}

/** The summary fields the comparison needs (src/output/summary.ts). */
export interface SummaryView {
    language?: string;
    modules: { runId: string; module: string; params: Record<string, unknown> }[];
    layout: string;
    notes: { code: string }[];
}

const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const leadsRuns = (s: SummaryView) => s.modules.filter((m) => m.module === 'leads');
const hasNote = (s: SummaryView, ...codes: string[]) => s.notes.some((n) => codes.includes(n.code));
const firstParams = (s: SummaryView) => leadsRuns(s)[0]?.params ?? {};
const densityRuns = (s: SummaryView) => s.modules.filter((m) => m.module === 'density');
const densityCategories = (s: SummaryView) => list(densityRuns(s)[0]?.params.categories);
const hoursRuns = (s: SummaryView) => s.modules.filter((m) => m.module === 'hours');
const exploreRuns = (s: SummaryView) => s.modules.filter((m) => m.module === 'explore');

/** Expected choice of each question, as a check on the summary (quickstart of specs 004, 007, 008 and 009). */
export const EXPECTED_CHECKS: ((s: SummaryView, selection: string) => boolean)[] = [
    (s) => list(firstParams(s).categories).includes('Farmacia') && list(firstParams(s).gaps).includes('noWebsite'),
    (s) => list(firstParams(s).categories).some((c) => /ristorante|restaurant|pizzeria|trattoria/i.test(String(c))),
    (s) => list(firstParams(s).gaps).includes('unclaimed'),
    (s) => firstParams(s).topK === 5 && firstParams(s).minReviews === 100,
    (s) => hasNote(s, 'category-not-found', 'question-not-covered'),
    (s, selection) => hasNote(s, 'question-not-covered') || selection === 'default',
    (s) =>
        list(firstParams(s).categories).includes('Pizza restaurant') && list(firstParams(s).gaps).includes('unclaimed'),
    (s) => list(firstParams(s).categories).includes('Steak house') && list(firstParams(s).gaps).includes('noWebsite'),
    (s) => leadsRuns(s).length === 1 && list(firstParams(s).categories).length === 0,
    (s) => leadsRuns(s).length === 2,
    (s) => densityRuns(s).length >= 1 || exploreRuns(s).some((r) => r.params.groupBy === 'neighborhood'),
    (s) => s.modules.every((m) => ['leads', 'density', 'hours'].includes(m.module)),
    (s) => densityCategories(s).some((c) => /farmaci/i.test(String(c))),
    (s) => densityCategories(s).includes('Steak house'),
    (s) => list(hoursRuns(s)[0]?.params.categories).some((c) => /farmaci/i.test(String(c))),
    (s) => hoursRuns(s).length >= 1 && Number(hoursRuns(s)[0]?.params.fromHour ?? 0) >= 18,
    (s) =>
        exploreRuns(s).some(
            (r) =>
                r.params.groupBy === 'postalCode' && list(r.params.categories).some((c) => /farmaci/i.test(String(c))),
        ),
    (s) =>
        exploreRuns(s).some(
            (r) =>
                r.params.groupBy === 'none' &&
                (r.params.reviews as { atLeast?: number } | undefined)?.atLeast === 1000 &&
                (r.params.rating as { below?: number } | undefined)?.below === 4.5,
        ),
    (s) => leadsRuns(s).length >= 1 && exploreRuns(s).some((r) => r.params.groupBy === 'postalCode'),
    (s) => leadsRuns(s).length >= 1 && exploreRuns(s).length === 0,
];

export interface RealRunOutcome {
    label: string;
    question?: string;
    expected?: string;
    asExpected?: boolean;
    status: string;
    modules: string;
    layout: string;
    llmCalls: number;
    /** Spec 011: choice calls answered by the primary model, of those sent. */
    choiceByPrimary?: number;
    choiceCalls?: number;
    composeSecs?: number;
    inputTokens: number;
    outputTokens: number;
    llmCostUsd: number;
    runCostUsd: number;
    scraperCostUsd: number;
    durationSecs: number;
    memMaxMb: number;
    reportUrl: string;
}

const usd = (n: number) => `${n.toFixed(4)} $`;

/** Layout written by the LLM, whole or in part (spec 012): every outcome but the standard layout. */
export const isLlmLayout = (layout: string) =>
    ['llm', 'llm-repaired', 'llm-corrected', 'llm-corrected-repaired', 'llm-partial'].includes(layout);

/** Layout accepted without a correction call (spec 012 SC-002). */
export const isFirstTryLayout = (layout: string) => layout === 'llm' || layout === 'llm-repaired';

/** "llm 12, llm-repaired 5, fallback 1": layout outcomes counted, in a fixed order. */
export function layoutCounts(rows: { layout: string }[]): string {
    const counts = new Map<string, number>();
    for (const r of rows) counts.set(r.layout, (counts.get(r.layout) ?? 0) + 1);
    return [...counts.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => `${k} ${v}`)
        .join(', ');
}

/** One rejected layout answer of the corpus (data-model.md "Risposta rifiutata salvata", spec 012). */
export interface CorpusEntry {
    question: string;
    fixture: string;
    language: string;
    runs: { runId: string; module: string; params: Record<string, unknown> }[];
    attempt: 1 | 2;
    program: string;
    errors: { code: string; message: string; statementId?: string; kind?: string }[];
}

/** File name of a corpus entry: question number (two digits) and attempt, e.g. "07-2.json". */
export function corpusFileName(questionNumber: number, attempt: number): string {
    return `${String(questionNumber).padStart(2, '0')}-${attempt}.json`;
}

/** Corpus entries of one run from its LAYOUT_REJECTED record and its summary. */
export function corpusEntries(
    record: unknown,
    context: Omit<CorpusEntry, 'attempt' | 'program' | 'errors'>,
): CorpusEntry[] {
    if (!Array.isArray(record)) return [];
    return record
        .filter(
            (r): r is { attempt: 1 | 2; program: string; errors: CorpusEntry['errors'] } =>
                typeof r === 'object' &&
                r !== null &&
                (r.attempt === 1 || r.attempt === 2) &&
                typeof r.program === 'string' &&
                Array.isArray(r.errors),
        )
        .map((r) => ({ ...context, attempt: r.attempt, program: r.program, errors: r.errors }));
}

/** SC-005 of spec 004 asked 10 of 12: the same share, rounded up, of the questions run. */
export function passThreshold(questions: number): number {
    return Math.ceil((questions * 10) / 12);
}

/** Markdown of the results (data-model.md RealRunOutcome), with the SC-005 verdict of spec 004. */
export function resultsMarkdown(rows: RealRunOutcome[], date: string): string {
    const evalRows = rows.filter((r) => r.question !== undefined && r.label.startsWith('#'));
    const asExpected = evalRows.filter((r) => r.asExpected).length;
    const noFallback = evalRows.filter((r) => isLlmLayout(r.layout)).length;
    const firstTry = evalRows.filter((r) => isFirstTryLayout(r.layout)).length;
    const avgLlm = evalRows.length > 0 ? evalRows.reduce((s, r) => s + r.llmCostUsd, 0) / evalRows.length : 0;
    const need = passThreshold(evalRows.length);
    const avgRun = evalRows.length > 0 ? evalRows.reduce((s, r) => s + r.runCostUsd, 0) / evalRows.length : 0;
    const choiceCalls = evalRows.reduce((s, r) => s + (r.choiceCalls ?? 0), 0);
    const choiceByPrimary = evalRows.reduce((s, r) => s + (r.choiceByPrimary ?? 0), 0);
    const primaryShare = choiceCalls > 0 ? choiceByPrimary / choiceCalls : 0;
    const avgCompose =
        evalRows.length > 0 ? evalRows.reduce((s, r) => s + (r.composeSecs ?? 0), 0) / evalRows.length : 0;
    const lines = [
        '# Run reali sulla piattaforma Apify',
        '',
        `Data: ${date}. Actor privato sull'account del gestore, memoria ${RUN_OPTIONS.memory} MB, scritto da \`scripts/real-runs.ts\` (spec 006, US5).`,
        '',
        '| Run | Domanda | Attesa | Esito | Moduli | Impaginazione | Chiamate LLM | Scelta da Haiku | Composizione | Token (in/out) | Costo LLM | Costo run | Costo scraper | Durata | Memoria max |',
        '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|',
        ...rows.map(
            (r) =>
                `| ${r.label} | ${r.question ?? ''} | ${r.expected ?? ''} | ${r.asExpected === undefined ? r.status : r.asExpected ? '✅' : '❌'} | ` +
                `${r.modules} | ${r.layout} | ${r.llmCalls} | ${r.choiceByPrimary ?? 0}/${r.choiceCalls ?? 0} | ` +
                `${r.composeSecs ?? 0} s | ${r.inputTokens}/${r.outputTokens} | ${usd(r.llmCostUsd)} | ` +
                `${usd(r.runCostUsd)} | ${usd(r.scraperCostUsd)} | ${r.durationSecs} s | ${r.memMaxMb} MB |`,
        ),
        '',
        '## Prova reale della composizione (SC-005 della 004)',
        '',
        `- Scelte attese: ${asExpected} su ${evalRows.length} (soglia ${need}) ${asExpected >= need ? '✅' : '❌'}`,
        `- Impaginazioni senza riserva: ${noFallback} su ${evalRows.length} (soglia ${need}) ${noFallback >= need ? '✅' : '❌'}`,
        `- Impaginazioni accettate o riparate alla prima risposta: ${firstTry} su ${evalRows.length} (spec 012 SC-002: almeno l'80%) ${firstTry >= Math.ceil(evalRows.length * 0.8) ? '✅' : '❌'}`,
        `- Esiti dell'impaginazione: ${layoutCounts(evalRows)}`,
        `- Costo medio della composizione: ${usd(avgLlm)} per report (soglia 0,05 $) ${avgLlm < 0.05 ? '✅' : '❌'}`,
        `- Chiamate di scelta risposte da Haiku: ${choiceByPrimary} su ${choiceCalls} (${Math.round(primaryShare * 100)}%, soglia 95%, spec 011 SC-001) ${primaryShare >= 0.95 ? '✅' : '❌'}`,
        `- Tempo medio della composizione: ${avgCompose.toFixed(1)} s (spec 011 SC-004: al più 5 s in più dell'ultimo giro completo)`,
        '',
        '## Costo per report',
        '',
        `- Modalità dataset (100 attività): costo medio della run ${usd(avgRun)}, di cui LLM ${usd(avgLlm)}.`,
        ...rows
            .filter((r) => r.label === 'search')
            .map(
                (r) =>
                    `- Modalità autonoma (${SEARCH.maxPlaces} attività): run ${usd(r.runCostUsd)}, scraper ${usd(r.scraperCostUsd)}.`,
            ),
        '',
    ];
    return lines.join('\n');
}

function fixtureRows(file: string): unknown[] {
    return JSON.parse(readFileSync(new URL(`../test/fixtures/${file}.json`, import.meta.url), 'utf8')) as unknown[];
}

async function main(argv: string[]): Promise<number> {
    if (!argv.includes('--confirm-paid-run')) {
        console.error(
            'This script runs the actor on the Apify platform and costs money. Run it only with the ok of the owner:',
        );
        console.error('  NODE_USE_ENV_PROXY=1 npx tsx scripts/real-runs.ts --confirm-paid-run [--skip-push] [n ...]');
        return 2;
    }
    const token = process.env.APIFY_TOKEN;
    if (!token) {
        console.error('Set APIFY_TOKEN.');
        return 2;
    }
    const client = new ApifyClient({ token });
    const me = await client.user('me').get();
    if (!me?.username) {
        console.error('Cannot read the account of APIFY_TOKEN.');
        return 2;
    }
    const actorId = `${me.username}/${ACTOR_NAME}`;

    if (!argv.includes('--skip-push')) {
        console.log(`Building ${actorId} on the platform…`);
        execFileSync('npx', ['-y', 'apify-cli@latest', 'push', '--force'], {
            stdio: 'inherit',
            env: { ...process.env, APIFY_TOKEN: token },
        });
    }
    const diagnostics = argv.includes('--layout-diagnostics');
    const envVars = client.actor(actorId).version(ACTOR_VERSION).envVars();
    // Environment variables of a version reach the runs only after a new build.
    const rebuild = async () => {
        const build = await client.actor(actorId).build(ACTOR_VERSION);
        const done = await client.build(build.id).waitForFinish();
        if (done.status !== 'SUCCEEDED') throw new Error(`Build ${build.id} ended ${done.status}`);
    };
    if (diagnostics) {
        console.log(`Turning ${LAYOUT_DIAGNOSTICS_ENV} on and rebuilding…`);
        await client
            .actor(actorId)
            .version(ACTOR_VERSION)
            .envVar(LAYOUT_DIAGNOSTICS_ENV)
            .delete()
            .catch(() => undefined);
        await envVars.create({ name: LAYOUT_DIAGNOSTICS_ENV, value: 'on' });
        await rebuild();
        mkdirSync(CORPUS_DIR, { recursive: true });
    }

    const datasetIds: Record<string, string> = {};
    for (const [key, { name, file }] of Object.entries(FIXTURE_DATASETS)) {
        const dataset = await client.datasets().getOrCreate(name);
        if (dataset.itemCount === 0)
            await client.dataset(dataset.id).pushItems(fixtureRows(file) as Record<string, unknown>[]);
        datasetIds[key] = dataset.id;
    }

    const picked = argv.filter((a) => /^\d+$/.test(a)).map(Number);
    const jobs: { label: string; input: Record<string, unknown>; n?: number }[] = [
        ...QUESTIONS.map((q, i) => ({
            label: `#${i + 1}`,
            n: i,
            input: { datasetId: datasetIds[q.fixture], question: q.question, maxPlaces: 100 },
        })).filter((j) => picked.length === 0 || picked.includes(j.n + 1)),
        ...(picked.length === 0 || picked.includes(QUESTIONS.length + 1) ? [{ label: 'search', input: SEARCH }] : []),
    ];

    const results: RealRunOutcome[] = [];
    try {
        for (const job of jobs) {
            console.log(`Run ${job.label}…`);
            const run = await client
                .actor(actorId)
                .call(job.input, { memory: RUN_OPTIONS.memory, runTimeoutSecs: RUN_OPTIONS.timeout, log: null });
            const full = await client.run(run.id).get();
            const log = (await client.log(run.id).get()) ?? '';
            const { items } = await client.dataset(run.defaultDatasetId).listItems({ limit: 1 });
            const summary = (items[0] ?? { modules: [], layout: '-', notes: [] }) as unknown as SummaryView & {
                reportUrl?: string;
            };
            const composition = logData(log, 'Composition summary') as CompositionLog | undefined;
            const acquired = logData(log, 'Data acquired');
            let scraperCostUsd = 0;
            if (typeof acquired?.scraperRunId === 'string') {
                scraperCostUsd = (await client.run(acquired.scraperRunId).get())?.usageTotalUsd ?? 0;
            }
            const q = job.n === undefined ? undefined : QUESTIONS[job.n];
            if (diagnostics && job.n !== undefined && q) {
                if (!log.includes(`${LAYOUT_DIAGNOSTICS_ENV} is on`))
                    throw new Error('Diagnostics are not on in the run.');
                const record = await client.keyValueStore(run.defaultKeyValueStoreId).getRecord(LAYOUT_REJECTED_KEY);
                const entries = corpusEntries(record?.value, {
                    question: q.question,
                    fixture: q.fixture,
                    language: summary.language ?? '',
                    runs: summary.modules,
                });
                for (const entry of entries) {
                    writeFileSync(
                        `${CORPUS_DIR}/${corpusFileName(job.n + 1, entry.attempt)}`,
                        JSON.stringify(entry, null, 2) + '\n',
                    );
                }
                console.log(`  ${entries.length} rejected layout answers saved`);
            }
            const check = job.n === undefined ? undefined : EXPECTED_CHECKS[job.n];
            const stats = (full?.stats ?? {}) as { durationMillis?: number; memMaxBytes?: number };
            results.push({
                label: job.label,
                ...(q
                    ? { question: q.question, expected: q.expected }
                    : { question: `${SEARCH.searchTerms.join(', ')} @ ${SEARCH.location}` }),
                ...(check
                    ? { asExpected: run.status === 'SUCCEEDED' && check(summary, composition?.origin.selection ?? '') }
                    : {}),
                status: run.status,
                modules: summary.modules.map((m) => `${m.module} ${JSON.stringify(m.params)}`).join('; '),
                layout: summary.layout,
                llmCalls: composition?.calls ?? 0,
                ...(() => {
                    const stats = choiceStats(log);
                    return {
                        choiceCalls: stats.calls,
                        choiceByPrimary: stats.byPrimary,
                        composeSecs: composeSecs(log),
                    };
                })(),
                inputTokens: composition?.inputTokens ?? 0,
                outputTokens: composition?.outputTokens ?? 0,
                llmCostUsd: composition?.cost ?? 0,
                runCostUsd: full?.usageTotalUsd ?? 0,
                scraperCostUsd,
                durationSecs: Math.round((stats.durationMillis ?? 0) / 1000),
                memMaxMb: Math.round((stats.memMaxBytes ?? 0) / 1_048_576),
                reportUrl: summary.reportUrl ?? '',
            });
            console.log(`  ${run.status}, ${results.at(-1)?.layout}, run ${usd(results.at(-1)?.runCostUsd ?? 0)}`);
        }
    } finally {
        if (diagnostics) {
            // Never leave the diagnostics on, also when a run or a download fails.
            console.log(`Removing ${LAYOUT_DIAGNOSTICS_ENV} and rebuilding…`);
            await client.actor(actorId).version(ACTOR_VERSION).envVar(LAYOUT_DIAGNOSTICS_ENV).delete();
            await rebuild();
        }
    }
    mkdirSync('out', { recursive: true });
    writeFileSync('out/real-runs.json', JSON.stringify(results, null, 2));
    const date = new Date().toISOString().slice(0, 10);
    const doc = picked.length === 0 ? 'docs/run-reali.md' : `docs/run-reali-${date}-domande-${picked.join('-')}.md`;
    writeFileSync(doc, resultsMarkdown(results, date));
    console.log(`Written ${doc} and out/real-runs.json`);
    return 0;
}

if (process.argv[1]?.endsWith('real-runs.ts')) {
    process.exitCode = await main(process.argv.slice(2));
}
