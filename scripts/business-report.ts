/**
 * Business report on demand (spec 015, contracts/business-report.md): reads the actor's stats and prices, the
 * account usage and the telemetry from Apify (read only, no LLM) and writes an Italian HTML page for a phone and a
 * short Markdown summary.
 *
 *   npx tsx scripts/business-report.ts [--from YYYY-MM] [--to YYYY-MM] [--file records.json]
 *       [--exclude-days YYYY-MM-DD[,YYYY-MM-DD..YYYY-MM-DD]] [--out dir]
 *
 * Needs APIFY_TOKEN (the operator's; cloud: NODE_USE_ENV_PROXY=1). Exit codes: 0 written, 1 bad arguments,
 * 2 a source could not be read (nothing written).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseReportArgs, type ReportArgs } from './business-report/args.js';
import { renderReportHtml } from './business-report/html.js';
import { renderReportMarkdown } from './business-report/markdown.js';
import { buildReportData } from './business-report/metrics.js';
import { apifyReader, loadSources, SourceError, type ApifyReader } from './business-report/sources.js';

export async function runBusinessReport(
    argv: readonly string[],
    makeReader: () => ApifyReader,
    now: Date = new Date(),
): Promise<{ code: number; files: string[] }> {
    let args: ReportArgs;
    try {
        args = parseReportArgs(argv, now);
    } catch (error) {
        console.error((error as Error).message);
        return { code: 1, files: [] };
    }
    let data;
    try {
        const sources = await loadSources(makeReader(), args, now);
        data = buildReportData(sources, args, now);
    } catch (error) {
        if (!(error instanceof SourceError)) throw error;
        console.error(error.message);
        return { code: 2, files: [] };
    }
    mkdirSync(args.outDir, { recursive: true });
    const files = [join(args.outDir, 'report.html'), join(args.outDir, 'riepilogo.md')];
    writeFileSync(files[0]!, renderReportHtml(data));
    writeFileSync(files[1]!, renderReportMarkdown(data));
    for (const f of files) console.log(`Written ${f}`);
    return { code: 0, files };
}

if (process.argv[1]?.endsWith('business-report.ts')) {
    const result = await runBusinessReport(process.argv.slice(2), () => {
        const token = process.env.APIFY_TOKEN;
        if (!token) throw new SourceError('APIFY_TOKEN is required (the operator token)');
        return apifyReader(token);
    });
    process.exitCode = result.code;
}
