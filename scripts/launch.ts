/**
 * Store launch (spec 002), repeatable. Uses the account of APIFY_TOKEN.
 *
 *   NODE_USE_ENV_PROXY=1 npx tsx scripts/launch.ts <step> --confirm
 *
 * setup       private: price list, run options, example input, texts, telemetry variables and monthly cleanup
 * test-tasks  PAID: one run of each public task (or of the names given); reports in out/launch/. Log it in docs/spese.md
 * publish     PUBLIC: shows the Actor in Apify Store
 * tasks       PUBLIC: creates or updates the example tasks by name
 * check       reads back Actor, tasks and schedule (no --confirm needed)
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { ApifyClient } from 'apify-client';
import { ACTOR_NAME, ACTOR_VERSION, CLEANUP, pricingInfo, RUN_OPTIONS, STORE_PAGE } from './launch/store.js';
import { PUBLIC_TASKS } from './launch/tasks.js';

const API = 'https://api.apify.com/v2';
const OUT = 'out/launch';

/** The prefilled values of the input schema: what the daily Store test runs with. */
export function exampleInput(): Record<string, unknown> {
    const schema = JSON.parse(readFileSync(new URL('../.actor/input_schema.json', import.meta.url), 'utf8')) as {
        properties: Record<string, { prefill?: unknown }>;
    };
    return Object.fromEntries(
        Object.entries(schema.properties)
            .filter(([, p]) => p.prefill !== undefined)
            .map(([name, p]) => [name, p.prefill]),
    );
}

type Json = Record<string, unknown>;

async function api(method: string, path: string, body?: unknown): Promise<Json> {
    const res = await fetch(`${API}${path}`, {
        method,
        headers: { Authorization: `Bearer ${process.env.APIFY_TOKEN}`, 'Content-Type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${text.slice(0, 500)}`);
    return (text ? (JSON.parse(text) as { data: Json }).data : {}) ?? {};
}

const items = async (path: string) => ((await api('GET', path)).items ?? []) as Json[];

async function setup(user: string): Promise<void> {
    const actor = await api('GET', `/acts/${user}~${ACTOR_NAME}`);
    const { categories, ...texts } = STORE_PAGE;
    await api('PUT', `/acts/${String(actor.id)}`, {
        ...texts,
        defaultRunOptions: RUN_OPTIONS,
        exampleRunInput: {
            body: JSON.stringify(exampleInput(), null, 2),
            contentType: 'application/json; charset=utf-8',
        },
    });
    // The Store may assign the categories itself: a refusal must not stop the launch.
    await api('PUT', `/acts/${String(actor.id)}`, { categories }).catch((err: unknown) =>
        console.warn(`Categories not set: ${String(err)}`),
    );
    // The API keeps the past price lists: a new one is appended, and only when it differs from the last. Once the Actor
    // is public a change needs a decision and maybe a notice, so the list is left as it is.
    const past = (actor.pricingInfos ?? []) as Json[];
    const next = pricingInfo();
    const same = (p: Json | undefined) =>
        p !== undefined &&
        p.minimalMaxTotalChargeUsd === next.minimalMaxTotalChargeUsd &&
        isDeepStrictEqual(p.pricingPerEvent, next.pricingPerEvent);
    if (same(past.at(-1))) console.log('Price list already set.');
    else if (actor.isPublic) console.warn('The Actor is public: price list left as it is.');
    else {
        const now = new Date().toISOString();
        await api('PUT', `/acts/${String(actor.id)}`, {
            pricingInfos: [...past, { ...next, createdAt: now, startedAt: now }],
        });
    }

    // Telemetry switch, scoped token and operator ID, copied from this environment when present (docs/sviluppo.md).
    // They reach the runs with the next build.
    for (const name of ['REPORT_TELEMETRY', 'REPORT_TELEMETRY_TOKEN', 'REPORT_TELEMETRY_OPERATOR_USER_ID']) {
        const value = process.env[name];
        const path = `/acts/${String(actor.id)}/versions/${ACTOR_VERSION}/env-vars`;
        if (!value || (await items(path)).some((v) => v.name === name)) continue;
        await api('POST', path, { name, value, isSecret: name.endsWith('TOKEN') });
        console.log(`Environment variable ${name} set.`);
    }

    const cleanup = await api('GET', `/acts/${user}~${CLEANUP.actorName}`);
    if (!(await items('/schedules?limit=1000')).some((s) => s.name === CLEANUP.schedule)) {
        await api('POST', '/schedules', {
            name: CLEANUP.schedule,
            cronExpression: CLEANUP.cronExpression,
            timezone: CLEANUP.timezone,
            isEnabled: true,
            isExclusive: true,
            actions: [
                {
                    type: 'RUN_ACTOR',
                    actorId: cleanup.id,
                    runInput: { body: JSON.stringify(CLEANUP.input), contentType: 'application/json; charset=utf-8' },
                },
            ],
        });
    }
}

async function testTasks(user: string, names: readonly string[]): Promise<void> {
    const client = new ApifyClient({ token: process.env.APIFY_TOKEN! });
    mkdirSync(OUT, { recursive: true });
    for (const task of PUBLIC_TASKS.filter((t) => names.length === 0 || names.includes(t.name))) {
        const run = await client
            .actor(`${user}/${ACTOR_NAME}`)
            .call(task.input, { memory: RUN_OPTIONS.memoryMbytes, log: null });
        const report = await client.keyValueStore(run.defaultKeyValueStoreId).getRecord('report.html');
        if (report) writeFileSync(`${OUT}/${task.name}.html`, String(report.value));
        const { items: rows } = await client.dataset(run.defaultDatasetId).listItems({ limit: 1 });
        writeFileSync(`${OUT}/${task.name}.json`, JSON.stringify(rows[0] ?? null, null, 2));
        const s = (rows[0] ?? {}) as { adsAnalyzed?: number; layout?: string; modules?: { module: string }[] };
        console.log(
            `${task.name}: ${run.status} ${run.id}, ${s.adsAnalyzed ?? 0} ads, ` +
                `${(s.modules ?? []).map((m) => m.module).join('+')}, ${s.layout ?? '-'}`,
        );
    }
}

async function publishTasks(user: string): Promise<void> {
    const actor = await api('GET', `/acts/${user}~${ACTOR_NAME}`);
    const existing = await items('/actor-tasks?limit=1000');
    for (const t of PUBLIC_TASKS) {
        const body = { name: t.name, title: t.title, description: t.description, input: t.input };
        const found = existing.find((e) => e.name === t.name && e.actId === actor.id);
        const saved = found
            ? await api('PUT', `/actor-tasks/${String(found.id)}`, body)
            : await api('POST', '/actor-tasks', { actId: actor.id, ...body });
        await api('PUT', `/actor-tasks/${String(saved.id)}`, {
            isPublic: true,
            title: t.title,
            description: t.description,
            publicConfig: {
                inputSchemaFields: Object.keys(t.input),
                datasetView: 'summary',
                seoTitle: t.seoTitle,
                seoDescription: t.seoDescription,
                faq: t.faq,
            },
        });
        console.log(`${t.name}: ${String(saved.id)}`);
    }
}

async function check(user: string): Promise<void> {
    const actor = await api('GET', `/acts/${user}~${ACTOR_NAME}`);
    const keys = 'isPublic isListed title description seoTitle seoDescription categories pictureUrl defaultRunOptions';
    for (const k of [...keys.split(' '), 'exampleRunInput', 'pricingInfos', 'actorPermissionLevel']) {
        console.log(`${k}: ${JSON.stringify(actor[k])}`);
    }
    for (const t of (await items('/actor-tasks?limit=1000')).filter((e) => e.actId === actor.id)) {
        const full = await api('GET', `/actor-tasks/${String(t.id)}`);
        console.log(`task ${String(full.name)}: public ${String(full.isPublic)}`);
    }
    for (const s of await items('/schedules?limit=1000')) {
        console.log(`schedule ${String(s.name)}: enabled ${String(s.isEnabled)}, next ${String(s.nextRunAt)}`);
    }
}

async function main(argv: string[]): Promise<number> {
    const [step, ...rest] = argv.filter((a) => !a.startsWith('--'));
    if (!process.env.APIFY_TOKEN || !step || (step !== 'check' && !argv.includes('--confirm'))) {
        console.error('Usage: scripts/launch.ts <setup|test-tasks|publish|tasks|check> --confirm, with APIFY_TOKEN.');
        return 2;
    }
    const user = String((await api('GET', '/users/me')).username);
    if (step === 'setup') await setup(user);
    else if (step === 'test-tasks') await testTasks(user, rest);
    else if (step === 'publish') await api('PUT', `/acts/${user}~${ACTOR_NAME}`, { isPublic: true });
    else if (step === 'tasks') await publishTasks(user);
    else if (step !== 'check') throw new Error(`Unknown step ${step}`);
    if (step !== 'test-tasks') await check(user);
    return 0;
}

if (process.argv[1]?.endsWith('launch.ts')) {
    process.exitCode = await main(process.argv.slice(2));
}
