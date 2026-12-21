import { readFileSync } from 'node:fs';
import { parseReportArgs } from '../../../scripts/business-report/args.js';
import { buildReportData, type ReportData } from '../../../scripts/business-report/metrics.js';
import { loadSources, type ApifyReader } from '../../../scripts/business-report/sources.js';

const fixture = (name: string): unknown =>
    JSON.parse(readFileSync(new URL(`../../fixtures/${name}`, import.meta.url), 'utf8'));

export const actorJson = () => fixture('business-report/actor.json');
export const actorWithRunStats = () => fixture('business-report/actor-with-run-stats.json');
export const usageJson = () => fixture('business-report/usage.json');
export const limitsJson = () => fixture('business-report/limits.json');
export const telemetryItems = () => fixture('telemetry-records.json') as Record<string, unknown>[];

export const NOW = new Date('2027-03-01T09:00:00Z');

/** Simulated Apify: telemetry filtered by the months asked, like the real datasets per month. */
export function fakeReader(
    options: {
        actor?: unknown;
        items?: Record<string, unknown>[];
        failActor?: boolean;
        failUsage?: boolean;
        failTelemetry?: boolean;
    } = {},
): ApifyReader & { monthsAsked: string[][] } {
    const monthsAsked: string[][] = [];
    return {
        monthsAsked,
        actor: () =>
            options.failActor ? Promise.reject(new Error('401')) : Promise.resolve(options.actor ?? actorJson()),
        usage: () => (options.failUsage ? Promise.reject(new Error('down')) : Promise.resolve(usageJson())),
        limits: () => Promise.resolve(limitsJson()),
        telemetry: (months) => {
            monthsAsked.push([...months]);
            if (options.failTelemetry) return Promise.reject(new Error('down'));
            const items = options.items ?? telemetryItems();
            return Promise.resolve(items.filter((i) => months.includes(String(i.finishedAt ?? '').slice(0, 7))));
        },
    };
}

export async function reportFor(argv: string[], reader: ApifyReader = fakeReader()): Promise<ReportData> {
    const args = parseReportArgs(argv, NOW);
    return buildReportData(await loadSources(reader, args, NOW), args, NOW);
}
