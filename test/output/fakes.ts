import type { Charger, ChargerPricing } from '../../src/output/charge.js';
import type { OutputStore } from '../../src/output/store.js';
import type { ActorDeps, PipelineLogger } from '../../src/pipeline.js';
import { createFakeGateway } from '../acquire/fake-gateway.js';
import { FakeLlm, type Scripted } from '../compose/fake-llm.js';
import { curiousRows, officialRows } from '../data/helpers.js';

export type StoreCall =
    | { op: 'saveRecord'; key: string; value: string; contentType: string }
    | { op: 'pushSummary'; item: Record<string, unknown> }
    | { op: 'publicUrl'; key: string }
    | { op: 'setStatus'; message: string; terminal: boolean };

/** In-memory OutputStore: records every call in order; can fail on a key or on the summary. */
export class FakeOutputStore implements OutputStore {
    readonly calls: StoreCall[] = [];
    readonly records = new Map<string, { value: string; contentType: string }>();
    readonly items: Record<string, unknown>[] = [];
    failOn: string | undefined;
    /** Simulates a private store: links carry a signature. */
    signed = false;

    async saveRecord(key: string, value: string, contentType: string): Promise<void> {
        this.calls.push({ op: 'saveRecord', key, value, contentType });
        if (this.failOn === key) throw new Error(`simulated failure saving ${key}`);
        this.records.set(key, { value, contentType });
    }

    async pushSummary(item: Record<string, unknown>): Promise<void> {
        this.calls.push({ op: 'pushSummary', item });
        if (this.failOn === 'summary') throw new Error('simulated failure pushing the summary');
        this.items.push(item);
    }

    async publicUrl(key: string): Promise<string> {
        this.calls.push({ op: 'publicUrl', key });
        const url = `https://api.apify.com/v2/key-value-stores/store1/records/${key}`;
        return this.signed ? `${url}?signature=sig-${key}` : url;
    }

    async setStatus(message: string, terminal: boolean): Promise<void> {
        this.calls.push({ op: 'setStatus', message, terminal });
    }

    ops(): string[] {
        return this.calls.map((c) => ('key' in c ? `${c.op}:${c.key}` : c.op));
    }
}

export interface ChargeRecord {
    event: string;
    requested: number;
    charged: number;
    /** Position among all store and charge calls, when given a shared clock. */
    at: number;
}

/** Charger that applies prices and limit like the SDK; counts survive a "restart" (reuse the same instance). */
export class FakeCharger implements Charger {
    readonly charges: ChargeRecord[] = [];
    readonly counts: Record<string, number> = {};
    throwOn: string | undefined;
    clock: () => number = () => this.charges.length;

    constructor(
        readonly payPerEvent = true,
        readonly prices: Record<string, number> = { report: 0.5, 'ad-analyzed': 0.01 },
        readonly maxTotalChargeUsd = Infinity,
    ) {}

    private chargedUsd(): number {
        return Object.entries(this.counts).reduce((sum, [e, n]) => sum + (this.prices[e] ?? 0) * n, 0);
    }

    pricing(): ChargerPricing {
        return {
            payPerEvent: this.payPerEvent,
            prices: this.prices,
            maxTotalChargeUsd: this.maxTotalChargeUsd,
            chargedUsd: this.chargedUsd(),
        };
    }

    chargedCount(event: string): number {
        return this.counts[event] ?? 0;
    }

    async charge(event: string, count: number): Promise<{ chargedCount: number }> {
        if (this.throwOn === event) throw new Error(`simulated charging failure for ${event}`);
        const price = this.prices[event] ?? 0;
        const left = this.maxTotalChargeUsd - this.chargedUsd();
        const affordable = price > 0 ? Math.floor(left / price + 1e-9) : count;
        const charged = Math.max(0, Math.min(count, affordable));
        this.counts[event] = (this.counts[event] ?? 0) + charged;
        this.charges.push({ event, requested: count, charged, at: this.clock() });
        return { chargedCount: charged };
    }

    total(event: string): number {
        return this.charges.filter((c) => c.event === event).reduce((s, c) => s + c.charged, 0);
    }
}

export function recordingLogger() {
    const lines: string[] = [];
    const logger: PipelineLogger = {
        info: (m) => lines.push(`info ${m}`),
        warning: (m) => lines.push(`warning ${m}`),
        error: (m) => lines.push(`error ${m}`),
    };
    return { logger, lines };
}

/** Dependencies of a whole run on the two fixtures, with everything simulated. */
export function actorDeps(
    options: {
        llm?: Scripted[];
        output?: FakeOutputStore;
        charger?: FakeCharger;
        datasets?: Record<string, unknown[]>;
    } = {},
) {
    const gateway = createFakeGateway({
        datasets: options.datasets ?? { curious: curiousRows(), official: officialRows() },
    });
    const output = options.output ?? new FakeOutputStore();
    const charger = options.charger ?? new FakeCharger();
    const { logger, lines } = recordingLogger();
    const llm = new FakeLlm(
        options.llm ?? [{ error: 'http' }, { error: 'http' }, { error: 'http' }, { error: 'http' }],
    );
    const deps: ActorDeps = { gateway, llm, logger, output, charger, runId: 'run1' };
    return { deps, gateway, output, charger, lines, llm };
}
