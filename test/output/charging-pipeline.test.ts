import { describe, expect, it } from 'vitest';
import { runActor } from '../../src/pipeline.js';
import { curiousRows } from '../data/helpers.js';
import { actorDeps, FakeCharger, FakeOutputStore } from './fakes.js';

/** A charger whose clock is the number of store calls made so far. */
function sharedClock() {
    const output = new FakeOutputStore();
    const charger = new FakeCharger();
    charger.clock = () => output.calls.length;
    return { output, charger };
}

describe('charging in the run (US3, FR-010, FR-011)', () => {
    it('charges 1 report + 1 per analyzed ad, after the three outputs are saved', async () => {
        const { output, charger } = sharedClock();
        const { deps } = actorDeps({ output, charger });
        const outcome = await runActor({ datasetId: 'curious' }, deps);
        if (outcome.status !== 'delivered') throw new Error('not delivered');
        expect(charger.total('report')).toBe(1);
        expect(charger.total('ad-analyzed')).toBe(outcome.summary.adsAnalyzed);
        const pushedAt = output.calls.findIndex((c) => c.op === 'pushSummary') + 1;
        for (const c of charger.charges) expect(c.at).toBeGreaterThanOrEqual(pushedAt);
    });

    it.each([
        ['rejected dataset', { datasetId: 'bad' }],
        ['missing dataset', { datasetId: 'nope' }],
        ['invalid input', { maxAds: 5 }],
    ])('charges nothing for a %s', async (_name, input) => {
        const { deps, charger, output } = actorDeps({
            datasets: { bad: [{ hello: 'world' }, { foo: 1 }], curious: curiousRows() },
        });
        const outcome = await runActor(input, deps);
        expect(outcome.status).toBe('failed');
        expect(charger.charges).toEqual([]);
        expect(output.calls).toEqual([]);
    });

    it('charges nothing when saving fails or the run stops before saving', async () => {
        for (const key of ['report.html', 'ads.json', 'summary']) {
            const output = new FakeOutputStore();
            output.failOn = key;
            const { deps, charger } = actorDeps({ output });
            expect((await runActor({ datasetId: 'curious' }, deps)).status).toBe('failed');
            expect(charger.charges).toEqual([]);
        }
        const { deps, charger } = actorDeps();
        deps.llm = { complete: () => Promise.reject(new Error('interrupted')) };
        await expect(runActor({ datasetId: 'curious', question: 'who first?' }, deps)).rejects.toThrow('interrupted');
        expect(charger.charges).toEqual([]);
    });

    it('stays delivered when charging fails or hits the limit, logging the uncharged events', async () => {
        const failing = new FakeCharger();
        failing.throwOn = 'ad-analyzed';
        const a = actorDeps({ charger: failing });
        expect((await runActor({ datasetId: 'curious' }, a.deps)).status).toBe('delivered');
        expect(a.lines.some((l) => /^error Charging failed: \d+ "ad-analyzed" events/.test(l))).toBe(true);

        const limited = new FakeCharger(true, undefined, 0.8);
        const b = actorDeps({ charger: limited });
        // The limit check would reduce the ads first; pretend the price rose after the check.
        b.deps.charger = {
            pricing: () => ({ ...limited.pricing(), maxTotalChargeUsd: Infinity }),
            chargedCount: (e) => limited.chargedCount(e),
            charge: (e, n) => limited.charge(e, n),
        };
        expect((await runActor({ datasetId: 'curious' }, b.deps)).status).toBe('delivered');
        expect(limited.total('ad-analyzed')).toBe(30);
        expect(b.lines.some((l) => l.startsWith('warning Charging limit reached'))).toBe(true);
    });
});

describe('restart (FR-014)', () => {
    it('charges nothing more when the same run repeats all stages', async () => {
        const charger = new FakeCharger();
        const first = actorDeps({ charger });
        await runActor({ datasetId: 'curious' }, first.deps);
        const after = charger.charges.length;
        const second = actorDeps({ charger });
        expect((await runActor({ datasetId: 'curious' }, second.deps)).status).toBe('delivered');
        expect(charger.charges.length).toBe(after);
        expect(charger.total('report')).toBe(1);
    });
});

describe('spending limit before acquisition', () => {
    const search = { keyword: 'materasso', country: 'IT', maxAds: 100 };

    it('stops before acquisition when the limit is too low, without charging', async () => {
        const charger = new FakeCharger(true, undefined, 0.55);
        const { deps, gateway, output } = actorDeps({ charger });
        const outcome = await runActor(search, deps);
        // 0.5 report + 10 × 0.01 + (10 + 30) × 0.00075 + 0.005 scraper start + 0.005 LLM = 0.64.
        expect(outcome).toEqual({
            status: 'failed',
            reason: 'spending-limit',
            code: 'spending-limit',
            message:
                'Your maximum cost per run (0.55 $) does not cover the Meta Ad Library scraper run and a report with ' +
                'at least 10 ads: set it to at least 0.64 $.',
        });
        expect(gateway.calls).toEqual({ runScraper: [], getScraperListing: 1, getDataset: [], listItems: [] });
        expect(output.calls).toEqual([]);
        expect(charger.charges).toEqual([]);
    });

    it('reduces the ads of a dataset to what the limit covers and says so', async () => {
        const charger = new FakeCharger(true, undefined, 0.8);
        const { deps, lines } = actorDeps({ charger });
        const outcome = await runActor({ datasetId: 'curious' }, deps);
        if (outcome.status !== 'delivered') throw new Error('not delivered');
        expect(outcome.summary.limitReduced).toEqual({ requested: 1000, applied: 30, reason: 'spending-limit' });
        expect(outcome.summary.adsAnalyzed).toBe(30);
        expect(charger.total('ad-analyzed')).toBe(30);
        expect(lines).toContain(
            'warning Maximum ads reduced from 1000 to 30 to stay within your maximum cost per run.',
        );
        expect(outcome.summary.notes.map((n) => n.code)).toContain('spending-limit-reduced');
    });

    it('says nothing when the dataset is smaller than what the limit covers', async () => {
        const { deps, lines } = actorDeps({ charger: new FakeCharger(true, undefined, 5) });
        const outcome = await runActor({ datasetId: 'curious' }, deps);
        if (outcome.status !== 'delivered') throw new Error('not delivered');
        expect(outcome.summary.adsAnalyzed).toBe(120);
        expect(outcome.summary.limitReduced).toBeNull();
        expect(lines.join('\n')).not.toContain('reduced');
    });

    it('passes the reduced limit and its own budget to the scraper', async () => {
        const { deps, gateway } = actorDeps({ charger: new FakeCharger(true, undefined, 1) });
        await runActor(search, deps);
        const call = gateway.calls.runScraper[0]!;
        const n = call.input.count;
        expect(n).toBeGreaterThan(10);
        expect(n).toBeLessThan(100);
        expect(call.input.limitPerSource).toBe(n);
        expect(0.5 + n * 0.01 + call.maxTotalChargeUsd! + 0.005).toBeLessThanOrEqual(1);
        expect(call.maxTotalChargeUsd).toBeGreaterThanOrEqual((n + 30) * 0.00075);
    });

    it('does not read the scraper price or limit the scraper without a spending limit', async () => {
        const { deps, gateway } = actorDeps({ charger: new FakeCharger(true) });
        await runActor(search, deps);
        expect(gateway.calls.getScraperListing).toBe(0);
        expect(gateway.calls.runScraper[0]?.maxTotalChargeUsd).toBeUndefined();
    });
});

describe('runs that are not pay-per-event (owner, local, not monetized)', () => {
    it('charges nothing and logs no limit warning', async () => {
        const charger = new FakeCharger(false);
        const { deps, lines } = actorDeps({ charger });
        const outcome = await runActor({ datasetId: 'curious' }, deps);
        expect(outcome.status).toBe('delivered');
        expect(charger.charges).toEqual([]);
        expect(lines.some((l) => l.startsWith('info Not a pay-per-event run: nothing charged.'))).toBe(true);
        expect(lines.some((l) => l.includes('Charging limit reached'))).toBe(false);
    });
});
