import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const PRICING = JSON.stringify({
    pricingModel: 'PAY_PER_EVENT',
    pricingPerEvent: {
        actorChargeEvents: {
            report: { eventTitle: 'Report', eventPriceUsd: 0.5 },
            'place-analyzed': { eventTitle: 'Place analyzed', eventPriceUsd: 0.01 },
        },
    },
});
const dirs: string[] = [];

/** Runs test/output/sdk-run.ts in a child process with local storage; no network (no token, not on Apify). */
function run(input: object, extraEnv: Record<string, string> = {}) {
    const storage = mkdtempSync(join(tmpdir(), 'gmaps-sdk-'));
    dirs.push(storage);
    const env: NodeJS.ProcessEnv = {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        CRAWLEE_STORAGE_DIR: storage,
        APIFY_LOCAL_STORAGE_DIR: storage,
        ACTOR_TEST_PAY_PER_EVENT: 'true',
        APIFY_ACTOR_PRICING_INFO: PRICING,
        APIFY_CHARGED_ACTOR_EVENT_COUNTS: '{}',
        DO_NOT_TRACK: '1',
        OPENUI_TELEMETRY_DISABLED: '1',
        ...extraEnv,
    };
    const stdout = execFileSync(
        join(ROOT, 'node_modules/.bin/tsx'),
        ['test/output/sdk-run.ts', JSON.stringify(input)],
        {
            cwd: ROOT,
            env,
            encoding: 'utf8',
        },
    );
    const line = stdout.split('\n').find((l) => l.startsWith('OUTCOME '));
    return { storage, outcome: JSON.parse(line?.slice(8) ?? '{}') as Record<string, unknown> };
}

function datasetItems(storage: string, name: string): Record<string, unknown>[] {
    const dir = join(storage, 'datasets', name);
    return readdirSync(dir)
        .filter((f) => f.endsWith('.json') && f !== '__metadata__.json')
        .sort()
        .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as Record<string, unknown>);
}

afterAll(() => {
    for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

describe('real SDK store and charger, local simulated charging (FR-016, T029)', () => {
    it('saves the three outputs and charges 1 report + n places in the charging log', () => {
        const { storage, outcome } = run({ datasetId: 'ny' });
        expect(outcome.status).toBe('delivered');
        const kv = join(storage, 'key_value_stores', 'default');
        const files = readdirSync(kv);
        expect(files.some((f) => f.startsWith('report.html'))).toBe(true);
        expect(files.some((f) => f.startsWith('places.json'))).toBe(true);
        const summary = datasetItems(storage, 'default');
        expect(summary).toHaveLength(1);
        expect(summary[0]?.formatVersion).toBe(1);
        const log = datasetItems(storage, 'charging-log');
        const total = (event: string) =>
            log.filter((l) => l.eventName === event).reduce((s, l) => s + Number(l.chargedCount), 0);
        expect(total('report')).toBe(1);
        expect(total('place-analyzed')).toBe(outcome.placesAnalyzed);
    }, 60_000);

    it('reduces maxPlaces under a spending limit and stops when the limit is too low', () => {
        const reduced = run({ datasetId: 'ny' }, { ACTOR_MAX_TOTAL_CHARGE_USD: '0.8' });
        expect(reduced.outcome.status).toBe('delivered');
        expect(Number(reduced.outcome.placesAnalyzed)).toBeLessThanOrEqual(30);
        const stopped = run({ datasetId: 'ny' }, { ACTOR_MAX_TOTAL_CHARGE_USD: '0.55' });
        expect(stopped.outcome).toEqual({ status: 'failed', message: expect.stringContaining('at least 0.60 $') });
        // Nothing charged: the charging log has no entries (the dataset may not even exist).
        const entries = existsSync(join(stopped.storage, 'datasets', 'charging-log'))
            ? datasetItems(stopped.storage, 'charging-log')
            : [];
        expect(entries).toEqual([]);
    }, 60_000);
});
