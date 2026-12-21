/**
 * Arguments of the business report command (spec 015, contracts/business-report.md, data-model.md ReportArgs).
 */
import { join } from 'node:path';

export interface ReportArgs {
    from: string;
    to: string;
    insightsFile?: string;
    telemetryFile?: string;
    /** Days (YYYY-MM-DD) left out of the customer counts, e.g. the operator's billing tests. */
    excludeDays: string[];
    outDir: string;
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

const monthOf = (date: Date) => date.toISOString().slice(0, 7);

/** Every day from `a` to `b`, both included, as YYYY-MM-DD (UTC). */
function daysBetween(a: string, b: string): string[] {
    const out: string[] = [];
    for (let t = Date.parse(`${a}T00:00:00Z`); t <= Date.parse(`${b}T00:00:00Z`); t += 86_400_000) {
        out.push(new Date(t).toISOString().slice(0, 10));
    }
    return out;
}

function parseExcludeDays(value: string, from: string, to: string): string[] {
    const days = new Set<string>();
    for (const part of value
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean)) {
        const [a, b, ...rest] = part.split('..');
        if (rest.length > 0 || !a || !DAY.test(a) || (b !== undefined && !DAY.test(b))) {
            throw new Error(`--exclude-days: "${part}" is not YYYY-MM-DD or YYYY-MM-DD..YYYY-MM-DD`);
        }
        const range = b === undefined ? [a] : daysBetween(a, b);
        if (range.length === 0) throw new Error(`--exclude-days: "${part}" ends before it starts`);
        for (const day of range) {
            if (day.slice(0, 7) < from || day.slice(0, 7) > to) {
                throw new Error(`--exclude-days: ${day} is outside the period ${from}..${to}`);
            }
            days.add(day);
        }
    }
    return [...days].sort();
}

export function parseReportArgs(argv: readonly string[], now: Date = new Date()): ReportArgs {
    const value = (flag: string) => {
        const i = argv.indexOf(flag);
        if (i < 0) return undefined;
        const v = argv[i + 1];
        if (v === undefined || v.startsWith('--')) throw new Error(`${flag} needs a value`);
        return v;
    };
    const from = value('--from') ?? monthOf(now);
    if (!MONTH.test(from)) throw new Error('--from must be a YYYY-MM month');
    const to = value('--to') ?? from;
    if (!MONTH.test(to) || to < from) throw new Error('--to must be a YYYY-MM month not before --from');
    const insightsFile = value('--insights');
    const telemetryFile = value('--file');
    const exclude = value('--exclude-days');
    return {
        from,
        to,
        ...(insightsFile ? { insightsFile } : {}),
        ...(telemetryFile ? { telemetryFile } : {}),
        excludeDays: exclude ? parseExcludeDays(exclude, from, to) : [],
        outDir: value('--out') ?? join('out', 'business-report', `${from}_${to}`),
    };
}

/** The period of the same length just before `from`..`to` (data-model.md, Regole). */
export function previousPeriod(from: string, to: string): { from: string; to: string } {
    const index = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1;
    const month = (i: number) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
    const length = index(to) - index(from) + 1;
    return { from: month(index(from) - length), to: month(index(from) - 1) };
}
