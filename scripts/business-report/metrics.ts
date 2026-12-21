/**
 * Every number of the business report, computed in code (spec 015 FR-004, FR-005, FR-008, FR-010, FR-011,
 * data-model.md ReportData and Regole).
 */
import type { TelemetryRecord } from '../../src/telemetry/index.js';
import { count } from '../telemetry-report.js';
import { previousPeriod, type ReportArgs } from './args.js';
import { estimateRevenue, type RevenueEstimate } from './revenue.js';
import type { AccountUsage, ActorStats, Sources } from './sources.js';

export const MAX_QUESTIONS = 200;

export interface QuestionRow {
    date: string;
    outcome: string;
    modules: string[];
    question: string;
    uncoveredParts: string[];
}

export interface RunsSection {
    customerRuns: number;
    operatorRunsExcluded: number;
    excludedDayRuns: number;
    invalidRecords: number;
    delivered: number;
    outcomes: [string, number][];
    reasons: [string, number][];
    perDay: [string, number][];
    modules: [string, number][];
    languages: [string, number][];
    layout: [string, number][];
    avgPlacesAnalyzed: number | null;
}

export interface Delta {
    previous: number | null;
    current: number | null;
}

export interface ReportData {
    meta: {
        from: string;
        to: string;
        previousFrom: string;
        previousTo: string;
        generatedAt: string;
        excludeDays: string[];
        notes: string[];
    };
    headline: {
        users30Days: number;
        customerRuns: number | null;
        successRate: number | null;
        revenue: RevenueEstimate | null;
        /** null when the previous period has no records (FR-011). */
        comparison: { customerRuns: Delta; successRate: Delta; revenueMaxUsd: Delta } | null;
    };
    store: ActorStats;
    runs: RunsSection | null;
    revenue: RevenueEstimate | null;
    costs: {
        llmAvgUsd: number | null;
        llmMaxUsd: number | null;
        usage: AccountUsage | null;
    };
    questions: { total: number; rows: QuestionRow[] } | null;
}

/** Customer runs: not the operator's, not on an excluded day (data-model.md, Regole). */
export function customerRuns(records: readonly TelemetryRecord[], excludeDays: readonly string[]): TelemetryRecord[] {
    const excluded = new Set(excludeDays);
    return records.filter((r) => !r.operatorRun && !excluded.has(r.finishedAt.slice(0, 10)));
}

const rate = (part: number, total: number) => (total === 0 ? null : part / total);
const mean = (values: readonly number[]) =>
    values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length;

function runsSection(all: readonly TelemetryRecord[], excludeDays: readonly string[], invalid: number): RunsSection {
    const excluded = new Set(excludeDays);
    const customer = customerRuns(all, excludeDays);
    const delivered = customer.filter((r) => r.outcome === 'delivered');
    return {
        customerRuns: customer.length,
        operatorRunsExcluded: all.filter((r) => r.operatorRun).length,
        excludedDayRuns: all.filter((r) => !r.operatorRun && excluded.has(r.finishedAt.slice(0, 10))).length,
        invalidRecords: invalid,
        delivered: delivered.length,
        outcomes: count(customer, (r) => r.outcome),
        reasons: count(
            customer.filter((r) => r.outcome !== 'delivered'),
            (r) => `${r.stage} / ${r.code ?? ''}${r.errorName ? ` (${r.errorName})` : ''}`,
        ),
        perDay: count(customer, (r) => r.finishedAt.slice(0, 10)).sort((a, b) => a[0].localeCompare(b[0])),
        modules: count(
            customer.flatMap((r) => r.modules),
            (m) => m.module,
        ),
        languages: count(customer, (r) => r.language),
        layout: count(delivered, (r) => r.layout),
        avgPlacesAnalyzed: mean(delivered.map((r) => r.places?.analyzed ?? 0)),
    };
}

function questionRows(customer: readonly TelemetryRecord[]): { total: number; rows: QuestionRow[] } {
    const withQuestion = customer.filter((r) => r.question);
    const rows = [...withQuestion]
        .sort((a, b) => b.finishedAt.localeCompare(a.finishedAt))
        .slice(0, MAX_QUESTIONS)
        .map((r) => ({
            date: r.finishedAt.slice(0, 10),
            outcome: r.outcome,
            modules: r.modules.map((m) => m.module),
            question: r.question ?? '',
            uncoveredParts: r.uncoveredParts,
        }));
    return { total: withQuestion.length, rows };
}

export function buildReportData(sources: Sources, args: ReportArgs, now: Date = new Date()): ReportData {
    const prev = previousPeriod(args.from, args.to);
    const notes = [...sources.notes];
    if (args.insightsFile) {
        notes.push("L'export di Insights non è ancora letto (arriva con un file di esempio): resta la stima.");
    }
    const records = sources.records;
    const customer = records ? customerRuns(records, args.excludeDays) : null;
    const pricing = sources.actor.pricing;
    if (!pricing) notes.push("L'actor non ha un prezzo a evento attivo: nessuna stima dei ricavi.");

    const revenue = customer && pricing ? estimateRevenue(customer, pricing) : null;
    if (revenue && revenue.unpricedEvents.length > 0) {
        notes.push(`Eventi senza prezzo attuale, esclusi dalla stima: ${revenue.unpricedEvents.join(', ')}.`);
    }
    const runs = records ? runsSection(records, args.excludeDays, sources.invalidRecords) : null;

    // The previous period has no excluded days: they are always inside the current one (args.ts).
    const previous = sources.previousRecords ? customerRuns(sources.previousRecords, []) : null;
    const comparison =
        customer && previous && previous.length > 0
            ? {
                  customerRuns: { previous: previous.length, current: customer.length },
                  successRate: {
                      previous: rate(previous.filter((r) => r.outcome === 'delivered').length, previous.length),
                      current: rate(customer.filter((r) => r.outcome === 'delivered').length, customer.length),
                  },
                  revenueMaxUsd: {
                      previous: pricing ? estimateRevenue(previous, pricing).grossMaxUsd : null,
                      current: revenue?.grossMaxUsd ?? null,
                  },
              }
            : null;

    const costs = customer?.map((r) => r.llm.totalCost) ?? [];
    return {
        meta: {
            from: args.from,
            to: args.to,
            previousFrom: prev.from,
            previousTo: prev.to,
            generatedAt: now.toISOString(),
            excludeDays: [...args.excludeDays],
            notes,
        },
        headline: {
            users30Days: sources.actor.stats.totalUsers30Days,
            customerRuns: customer?.length ?? null,
            successRate: runs ? rate(runs.delivered, runs.customerRuns) : null,
            revenue,
            comparison,
        },
        store: sources.actor.stats,
        runs,
        revenue,
        costs: {
            llmAvgUsd: mean(costs),
            llmMaxUsd: costs.length ? Math.max(...costs) : null,
            usage: sources.usage,
        },
        questions: customer ? questionRows(customer) : null,
    };
}
