/**
 * Schema probe of spec 011 (FR-006, research R9). PAID (well under $0.01): checks on the Apify platform which
 * structured-output schemas the primary model's provider accepts. It creates a temporary private actor that sends
 * each request to the primary model only (no fallback) through the Apify OpenRouter proxy, which answers only
 * inside a run, prints status and provider message per schema, then deletes the actor. Run only with Marco's ok.
 *
 *   NODE_USE_ENV_PROXY=1 npx tsx scripts/schema-probe.ts --confirm-paid-run
 *
 * Requests: the step-1 choice schema, one step-2 schema per catalog module, and the single schema of today
 * (control: expected to be refused). Messages are built from the Milano fixture with a fixed question.
 * Writes the raw results to out/schema-probe.json.
 *
 * With --latency, it times instead variants of the explore settings schema (011 real runs: its first request in a
 * run took about 15 s): each variant is sent twice, with a fresh name so that no earlier compilation is reused.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { ApifyClient } from 'apify-client';
import { buildCategoryList } from '../src/compose/categories.js';
import { COMPOSE_CONFIG } from '../src/compose/config.js';
import { PRIMARY_MODEL } from '../src/compose/llm/pricing.js';
import type { LlmMessage } from '../src/compose/llm/types.js';
import { choiceMessages, paramsMessages } from '../src/compose/select/prompt.js';
import { moduleChoiceJsonSchema, moduleParamsJsonSchema, paramsJsonSchema } from '../src/compose/select/schema.js';
import { validateAndNormalize } from '../src/data/index.js';
import { createCatalog } from '../src/modules/index.js';
import milanoRows from '../test/fixtures/milano-ristoranti-farmacie.json' with { type: 'json' };

process.env.DO_NOT_TRACK = '1';

const PROBE_ACTOR = 'gmaps-report-schema-probe';
const QUESTION = 'Restaurants with at least 1,000 reviews and a rating below 4.5, most reviewed first';

interface ProbeRequest {
    label: string;
    messages: LlmMessage[];
    maxTokens: number;
    jsonSchema: object;
}

/** Source of the temporary actor: plain fetch to the proxy, primary model only, reasoning off as in the client. */
const MAIN_JS = `
import { Actor } from 'apify';
await Actor.init();
const { model, requests } = await Actor.getInput();
for (const r of requests) {
    const started = Date.now();
    let status = 0, body = null;
    try {
        const res = await fetch('https://openrouter.apify.actor/api/v1/chat/completions', {
            method: 'POST',
            headers: { authorization: 'Bearer ' + process.env.APIFY_TOKEN, 'content-type': 'application/json' },
            body: JSON.stringify({
                model, messages: r.messages, max_tokens: r.maxTokens, reasoning: { enabled: false },
                usage: { include: true }, response_format: { type: 'json_schema', json_schema: r.jsonSchema },
            }),
        });
        status = res.status;
        body = await res.json().catch(() => null);
    } catch (err) { body = { error: { message: String(err) } }; }
    const raw = body?.error?.metadata?.raw;
    await Actor.pushData({
        label: r.label, status, ms: Date.now() - started, model: body?.model ?? null,
        error: body?.error ? [body.error.message, typeof raw === 'string' ? raw : raw ? JSON.stringify(raw) : ''].filter(Boolean).join(' | ').slice(0, 600) : null,
        content: body?.choices?.[0]?.message?.content?.slice(0, 1500) ?? null,
        usage: body?.usage ?? null,
    });
}
await Actor.exit();
`;

const PACKAGE_JSON = JSON.stringify({
    name: PROBE_ACTOR,
    version: '0.0.1',
    type: 'module',
    dependencies: { apify: '^3.4.0' },
});
const DOCKERFILE =
    'FROM apify/actor-node:22\nCOPY package.json ./\nRUN npm install --omit=dev --no-audit --no-fund\nCOPY . ./\nCMD ["node", "main.js"]\n';

/** The single schema of the 009 choice (every module's settings), kept here as the control: refused. */
function singleSchema(paramsSchemas: Parameters<typeof paramsJsonSchema>[0]) {
    return {
        name: 'module_selection',
        strict: false,
        schema: {
            type: 'object',
            additionalProperties: false,
            required: ['runs', 'language', 'uncovered'],
            properties: {
                runs: {
                    type: 'array',
                    maxItems: COMPOSE_CONFIG.MAX_RUNS,
                    items: {
                        type: 'object',
                        additionalProperties: false,
                        required: ['module', 'params'],
                        properties: {
                            module: { type: 'string' },
                            params: paramsJsonSchema(paramsSchemas),
                            as: { type: 'string' },
                        },
                    },
                },
                language: { type: 'string' },
                uncovered: {
                    type: 'array',
                    items: {
                        type: 'object',
                        additionalProperties: false,
                        required: ['part', 'reason'],
                        properties: { part: { type: 'string' }, reason: { type: 'string' } },
                    },
                },
            },
        },
    };
}

type Json = Record<string, unknown>;

/** Removes numeric and length bounds (the catalog still checks them after the answer). */
function withoutBounds(node: Json): Json {
    const out: Json = {};
    for (const [k, v] of Object.entries(node)) {
        if (['minimum', 'maximum', 'minItems', 'maxItems'].includes(k)) continue;
        if (k === 'properties') {
            out[k] = Object.fromEntries(
                Object.entries(v as Record<string, Json>).map(([n, c]) => [n, withoutBounds(c)]),
            );
        } else if (k === 'items' && v && typeof v === 'object') out[k] = withoutBounds(v as Json);
        else out[k] = v;
    }
    return out;
}

/** Ranges as flat settings: rating {atLeast, below} becomes ratingAtLeast and ratingBelow (latency only). */
function flatRanges(node: Json): Json {
    const properties: Record<string, Json> = {};
    for (const [name, child] of Object.entries(node.properties as Record<string, Json>)) {
        const nested = child.properties as Record<string, Json> | undefined;
        if (!nested) properties[name] = child;
        else for (const [k, v] of Object.entries(nested)) properties[`${name}${k[0]!.toUpperCase()}${k.slice(1)}`] = v;
    }
    return { ...node, properties };
}

function latencyRequests(): ProbeRequest[] {
    const accepted = validateAndNormalize(milanoRows as unknown[]);
    if (accepted.status !== 'accepted') throw new Error('The Milano fixture does not validate.');
    const { places, quality } = accepted;
    const catalog = createCatalog();
    const description = catalog.describe(quality);
    const categories = buildCategoryList(places, COMPOSE_CONFIG.CATEGORY_LIST_LIMIT);
    const base = moduleParamsJsonSchema('explore', catalog.declaration('explore').paramsSchema).schema as Json;
    const nonce = Date.now().toString(36);
    const variants: [string, Json][] = [
        ['current', base],
        ['no-bounds', withoutBounds(base)],
        ['flat-ranges', flatRanges(base)],
        ['no-bounds-flat', flatRanges(withoutBounds(base))],
    ];
    const messages = paramsMessages(QUESTION, description, categories, {
        module: 'explore',
        part: QUESTION,
        others: [],
    });
    return variants.flatMap(([label, schema]) =>
        [1, 2].map((n) => ({
            label: `${label}#${n}`,
            maxTokens: COMPOSE_CONFIG.PARAMS_MAX_OUTPUT,
            jsonSchema: {
                name: `explore_params_${label.replace(/-/g, '_')}_${nonce}`,
                strict: false,
                schema: { ...schema, description: `Settings of the module (${label} ${nonce})` },
            },
            messages,
        })),
    );
}

function probeRequests(): ProbeRequest[] {
    const accepted = validateAndNormalize(milanoRows as unknown[]);
    if (accepted.status !== 'accepted') throw new Error('The Milano fixture does not validate.');
    const { places, quality } = accepted;
    const catalog = createCatalog();
    const description = catalog.describe(quality);
    const categories = buildCategoryList(places, COMPOSE_CONFIG.CATEGORY_LIST_LIMIT);
    const ids = catalog.moduleIds();
    const requests: ProbeRequest[] = [
        {
            label: 'step1-choice',
            maxTokens: COMPOSE_CONFIG.SELECT_MAX_OUTPUT,
            jsonSchema: moduleChoiceJsonSchema(ids),
            messages: choiceMessages(QUESTION, description, categories),
        },
        ...ids.map((id) => ({
            label: `step2-${id}`,
            maxTokens: COMPOSE_CONFIG.PARAMS_MAX_OUTPUT,
            jsonSchema: moduleParamsJsonSchema(id, catalog.declaration(id).paramsSchema),
            messages: paramsMessages(QUESTION, description, categories, { module: id, part: QUESTION, others: [] }),
        })),
        {
            label: 'control-single-schema',
            maxTokens: 800,
            jsonSchema: singleSchema(ids.map((id) => catalog.declaration(id).paramsSchema)),
            // The 009 one-step prompt asked for modules and settings together; the schema is what is probed.
            messages: choiceMessages(QUESTION, description, categories),
        },
    ];
    return requests;
}

async function main(argv: string[]): Promise<number> {
    const requests = argv.includes('--latency') ? latencyRequests() : probeRequests();
    if (argv.includes('--dry-run')) {
        for (const r of requests) console.log(r.label, JSON.stringify(r.jsonSchema).length, 'chars of schema');
        return 0;
    }
    if (!argv.includes('--confirm-paid-run')) {
        console.error('This script runs a temporary actor on the Apify platform and costs money (under $0.01).');
        console.error('Run it only with the ok of the owner: npx tsx scripts/schema-probe.ts --confirm-paid-run');
        return 2;
    }
    const token = process.env.APIFY_TOKEN;
    if (!token) {
        console.error('Set APIFY_TOKEN.');
        return 2;
    }
    const client = new ApifyClient({ token });
    const existing = (await client.actors().list({ my: true })).items.find((a) => a.name === PROBE_ACTOR);
    if (existing) await client.actor(existing.id).delete();
    const actor = await client.actors().create({
        name: PROBE_ACTOR,
        isPublic: false,
        versions: [
            {
                versionNumber: '0.0',
                sourceType: 'SOURCE_FILES',
                buildTag: 'latest',
                sourceFiles: [
                    { name: 'package.json', format: 'TEXT', content: PACKAGE_JSON },
                    { name: 'main.js', format: 'TEXT', content: MAIN_JS },
                    { name: 'Dockerfile', format: 'TEXT', content: DOCKERFILE },
                ],
            },
        ],
    } as never);
    try {
        console.log('Building the probe actor…');
        const build = await client.actor(actor.id).build('0.0', { waitForFinish: 300 });
        const finished = await client.build(build.id).waitForFinish({ waitSecs: 300 });
        if (finished.status !== 'SUCCEEDED') throw new Error(`Build ${finished.status}`);
        console.log('Running the probe…');
        const run = await client
            .actor(actor.id)
            .call({ model: PRIMARY_MODEL, requests }, { memory: 256, runTimeoutSecs: 300, log: null });
        const { items } = await client.dataset(run.defaultDatasetId).listItems();
        mkdirSync('out', { recursive: true });
        writeFileSync(
            'out/schema-probe.json',
            JSON.stringify({ run: run.id, cost: run.usageTotalUsd, items }, null, 2),
        );
        for (const item of items as {
            label: string;
            status: number;
            ms: number;
            model: string | null;
            error: string | null;
            content: string | null;
            usage?: { cost?: number };
        }[]) {
            console.log(
                `${item.label}: HTTP ${item.status} ${item.ms} ms ${item.model ?? ''} ${item.error ?? 'ok'} ` +
                    `${item.usage?.cost ?? ''} ${argv.includes('--latency') ? (item.content ?? '').slice(-200) : ''}`,
            );
        }
        const full = await client.run(run.id).get();
        console.log(`Run ${run.id}: ${full?.status}, cost $${full?.usageTotalUsd ?? '?'}`);
    } finally {
        await client.actor(actor.id).delete();
        console.log('Probe actor deleted.');
    }
    return 0;
}

process.exitCode = await main(process.argv.slice(2));
