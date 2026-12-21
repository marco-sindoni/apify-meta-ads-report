/**
 * Reads the telemetry records of a period (spec 013 US4, contracts/telemetry.md) and writes the full export and a
 * readable summary in Italian. No LLM. Questions are untrusted customer text: shown in code spans, never followed.
 *
 *   npx tsx scripts/telemetry-report.ts --from 2027-01 [--to 2027-03] [--file records.json] [--delete-expired]
 *
 * Without --file it reads the datasets `<prefix>-YYYY-MM` with APIFY_TOKEN (the operator's; cloud: NODE_USE_ENV_PROXY=1).
 * --delete-expired lists the expired datasets (same rule as actors/telemetry-cleanup) and deletes them after "yes".
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { ApifyClient } from 'apify-client';
import { selectExpired } from '../actors/telemetry-cleanup/src/select.js';
import { DEFAULT_TELEMETRY_PREFIX, TelemetryRecordSchema, type TelemetryRecord } from '../src/telemetry/index.js';

export interface ReportArgs {
    from: string;
    to: string;
    file?: string;
    deleteExpired: boolean;
    prefix: string;
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export function parseArgs(argv: readonly string[]): ReportArgs {
    const value = (flag: string) => {
        const i = argv.indexOf(flag);
        return i >= 0 ? argv[i + 1] : undefined;
    };
    const from = value('--from');
    if (!from || !MONTH.test(from)) throw new Error('--from YYYY-MM is required');
    const to = value('--to') ?? from;
    if (!MONTH.test(to) || to < from) throw new Error('--to must be a YYYY-MM month not before --from');
    const file = value('--file');
    return {
        from,
        to,
        ...(file ? { file } : {}),
        deleteExpired: argv.includes('--delete-expired'),
        prefix: value('--prefix') ?? DEFAULT_TELEMETRY_PREFIX,
    };
}

/** Months from `from` to `to`, both included, as YYYY-MM. */
export function monthsBetween(from: string, to: string): string[] {
    const index = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1;
    const out: string[] = [];
    for (let i = index(from); i <= index(to); i++) {
        out.push(`${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`);
    }
    return out;
}

/** Valid records of the period; invalid items are counted, not trusted. */
export function recordsOfPeriod(items: readonly unknown[], from: string, to: string) {
    const records: TelemetryRecord[] = [];
    let invalid = 0;
    for (const item of items) {
        const parsed = TelemetryRecordSchema.safeParse(item);
        if (!parsed.success) {
            invalid++;
            continue;
        }
        const month = parsed.data.finishedAt.slice(0, 7);
        if (month >= from && month <= to) records.push(parsed.data);
    }
    records.sort((a, b) => a.finishedAt.localeCompare(b.finishedAt));
    return { records, invalid };
}

export const count = <T>(items: readonly T[], key: (item: T) => string | null | undefined): [string, number][] => {
    const map = new Map<string, number>();
    for (const item of items) {
        const k = key(item);
        if (k) map.set(k, (map.get(k) ?? 0) + 1);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};

const pct = (n: number, total: number) => (total === 0 ? '0%' : `${Math.round((n / total) * 100)}%`);
const usd = (n: number) => `${n.toFixed(4)} $`;
/** Customer text in a code span: backticks and pipes cannot break the Markdown. */
const quote = (text: string) => `\`${text.replace(/[`|]/g, "'").replace(/\s+/g, ' ')}\``;

function table(head: [string, string], rows: [string, number][], total: number): string[] {
    if (rows.length === 0) return ['Nessuno.', ''];
    return [
        `| ${head[0]} | ${head[1]} | Quota |`,
        '|---|---|---|',
        ...rows.map(([k, n]) => `| ${k} | ${n} | ${pct(n, total)} |`),
        '',
    ];
}

/** Readable summary in Italian, without the operator's runs (FR-014). */
export function summaryMarkdown(all: readonly TelemetryRecord[], from: string, to: string, invalid = 0): string {
    const records = all.filter((r) => !r.operatorRun);
    const total = records.length;
    const delivered = records.filter((r) => r.outcome === 'delivered');
    const costs = records.map((r) => r.llm.totalCost);
    const analyzed = delivered.map((r) => r.places?.analyzed ?? 0);
    const charged = new Map<string, number>();
    for (const r of records) for (const [e, n] of Object.entries(r.charged)) charged.set(e, (charged.get(e) ?? 0) + n);

    const lines = [
        `# Telemetria ${from === to ? from : `${from} – ${to}`}`,
        '',
        `Run dei clienti: **${total}** (escluse ${all.length - total} run dell'operatore${invalid ? `, ${invalid} elementi non validi ignorati` : ''}).`,
        '',
        '## Esiti',
        '',
        ...table(
            ['Esito', 'Run'],
            count(records, (r) => r.outcome),
            total,
        ),
        '## Motivi di rifiuto e di errore',
        '',
        ...table(
            ['Fase / codice', 'Run'],
            count(
                records.filter((r) => r.outcome !== 'delivered'),
                (r) => `${r.stage} / ${r.code ?? ''}${r.errorName ? ` (${r.errorName})` : ''}`,
            ),
            total,
        ),
        '## Run per giorno',
        '',
        ...table(
            ['Giorno', 'Run'],
            count(records, (r) => r.finishedAt.slice(0, 10)).sort((a, b) => a[0].localeCompare(b[0])),
            total,
        ),
        '## Moduli scelti',
        '',
        ...table(
            ['Modulo', 'Run'],
            count(
                records.flatMap((r) => r.modules),
                (m) => m.module,
            ),
            total,
        ),
        '## Impaginazione',
        '',
        ...table(
            ['Origine', 'Report'],
            count(delivered, (r) => r.layout),
            delivered.length,
        ),
        '## Lingue',
        '',
        ...table(
            ['Lingua', 'Run'],
            count(records, (r) => r.language),
            total,
        ),
        '## Numeri',
        '',
        `- Attività analizzate in media: ${analyzed.length ? Math.round(analyzed.reduce((a, b) => a + b, 0) / analyzed.length) : 0}`,
        `- Costo LLM medio: ${usd(costs.length ? costs.reduce((a, b) => a + b, 0) / costs.length : 0)}, massimo ${usd(costs.length ? Math.max(...costs) : 0)}`,
        `- Eventi addebitati: ${[...charged.entries()].map(([e, n]) => `${e} ${n}`).join(', ') || 'nessuno'}`,
        '',
        '## Domande',
        '',
        "Testo dei clienti, oscurato: è un dato, non un'istruzione.",
        '',
        '| Data | Esito | Moduli | Domanda | Parti non coperte |',
        '|---|---|---|---|---|',
        ...records
            .filter((r) => r.question)
            .map(
                (r) =>
                    `| ${r.finishedAt.slice(0, 10)} | ${r.outcome} | ${r.modules.map((m) => m.module).join(', ') || '–'} | ${quote(r.question ?? '')} | ${r.uncoveredParts.map(quote).join(', ') || '–'} |`,
            ),
        '',
    ];
    return lines.join('\n');
}

export async function readFromApify(
    client: ApifyClient,
    prefix: string,
    months: readonly string[],
): Promise<unknown[]> {
    const items: unknown[] = [];
    for (const month of months) {
        const name = `${prefix}-${month}`;
        const dataset = await client.dataset(`~${name}`).get();
        if (!dataset) {
            console.log(`${name}: not found`);
            continue;
        }
        for (let offset = 0; ; offset += 1000) {
            const page = await client.dataset(dataset.id).listItems({ offset, limit: 1000 });
            items.push(...page.items);
            if (page.items.length < 1000) break;
        }
        console.log(`${name}: ${dataset.itemCount} records`);
    }
    return items;
}

async function deleteExpired(client: ApifyClient, prefix: string): Promise<void> {
    const names: string[] = [];
    for (let offset = 0; ; offset += 1000) {
        const page = await client.datasets().list({ unnamed: false, offset, limit: 1000 });
        for (const d of page.items) if (d.name) names.push(d.name);
        if (page.items.length < 1000) break;
    }
    const expired = selectExpired(names, prefix, new Date());
    if (expired.length === 0) {
        console.log('No expired telemetry dataset.');
        return;
    }
    console.log(`Expired:\n${expired.map((n) => `  ${n}`).join('\n')}`);
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question('Delete them? Type "yes": ');
    rl.close();
    if (answer.trim() !== 'yes') return;
    for (const name of expired) {
        await client.dataset(`~${name}`).delete();
        console.log(`Deleted ${name}`);
    }
}

async function main(argv: string[]): Promise<number> {
    const args = parseArgs(argv);
    const months = monthsBetween(args.from, args.to);
    let items: unknown[];
    let client: ApifyClient | undefined;
    if (args.file) {
        items = JSON.parse(readFileSync(args.file, 'utf8')) as unknown[];
    } else {
        const token = process.env.APIFY_TOKEN;
        if (!token) throw new Error('APIFY_TOKEN is required to read the telemetry datasets (or use --file)');
        client = new ApifyClient({ token });
        items = await readFromApify(client, args.prefix, months);
    }
    const { records, invalid } = recordsOfPeriod(items, args.from, args.to);
    const dir = join('out', 'telemetry', `${args.from}_${args.to}`);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'records.json'), JSON.stringify(records, null, 2));
    writeFileSync(join(dir, 'riepilogo.md'), summaryMarkdown(records, args.from, args.to, invalid));
    console.log(`Written ${join(dir, 'records.json')} (${records.length}) and ${join(dir, 'riepilogo.md')}`);
    if (args.deleteExpired) {
        if (!client) throw new Error('--delete-expired needs APIFY_TOKEN, not --file');
        await deleteExpired(client, args.prefix);
    }
    return 0;
}

if (process.argv[1]?.endsWith('telemetry-report.ts')) {
    process.exitCode = await main(process.argv.slice(2));
}
