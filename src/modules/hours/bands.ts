import { encodeWeekband, MAX_BAND_HOUR, weekbandLabel } from '../weekband.js';
import { REASON_CODES, type Reason, type ReasonCode, type UncoveredBand } from './schema.js';
import { isUncovered, type ScoredSlot } from './score.js';
import { DAYS, HOURS_PER_DAY } from './week.js';

const round3 = (x: number) => Math.round(x * 1000) / 1000;
const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Fixed English labels; the page shows them from its it/en texts. */
export const REASON_LABELS: Record<ReasonCode, string> = {
    dayDrop: 'Fewer open than on other days at the same hour',
    contextDrop: 'Other businesses open, few of the searched ones',
};

/** Consecutive uncovered hours: `fromHour`–`toHour` of `day`, `toHour` past 24 when continuing after midnight. */
interface Run {
    day: number;
    fromHour: number;
    toHour: number;
    slots: ScoredSlot[];
}

const slotAt = (slots: readonly ScoredSlot[], day: number, hour: number) => slots[day * HOURS_PER_DAY + hour]!;

/** Step 1 of research R5: runs within a day, then a run reaching 24 continues into the next day's run from 0. */
function dayRuns(slots: readonly ScoredSlot[]): Run[] {
    const runs: Run[] = [];
    for (let day = 0; day < DAYS; day++) {
        let hour = 0;
        while (hour < HOURS_PER_DAY) {
            if (!isUncovered(slotAt(slots, day, hour))) {
                hour++;
                continue;
            }
            const start = hour;
            const members: ScoredSlot[] = [];
            while (hour < HOURS_PER_DAY && isUncovered(slotAt(slots, day, hour)))
                members.push(slotAt(slots, day, hour++));
            runs.push({ day, fromHour: start, toHour: hour, slots: members });
        }
    }
    for (const run of [...runs]) {
        if (run.toHour !== HOURS_PER_DAY || !runs.includes(run)) continue;
        const nextDay = (run.day + 1) % DAYS;
        const next = runs.find((r) => r.day === nextDay && r.fromHour === 0 && r !== run);
        if (!next || HOURS_PER_DAY + next.toHour > MAX_BAND_HOUR) continue;
        run.toHour = HOURS_PER_DAY + next.toHour;
        run.slots.push(...next.slots);
        runs.splice(runs.indexOf(next), 1);
    }
    return runs;
}

interface Band {
    dayFrom: number;
    dayTo: number;
    fromHour: number;
    toHour: number;
    slots: ScoredSlot[];
}

/** Step 2: runs with the same hours on consecutive days (Monday to Sunday, no wrap) become one band. */
function mergeDays(runs: readonly Run[]): Band[] {
    const sorted = [...runs].sort((a, b) => a.fromHour - b.fromHour || a.toHour - b.toHour || a.day - b.day);
    const bands: Band[] = [];
    for (const run of sorted) {
        const last = bands.at(-1);
        if (last && last.fromHour === run.fromHour && last.toHour === run.toHour && last.dayTo === run.day - 1) {
            last.dayTo = run.day;
            last.slots.push(...run.slots);
        } else {
            bands.push({
                dayFrom: run.day,
                dayTo: run.day,
                fromHour: run.fromHour,
                toHour: run.toHour,
                slots: [...run.slots],
            });
        }
    }
    return bands;
}

function bandRow(band: Band): Omit<UncoveredBand, 'rank'> {
    const s = band.slots;
    const openShare = round3(mean(s.map((x) => x.offerShare ?? 0)));
    const bestDayShare = round3(mean(s.map((x) => x.bestDayShare)));
    const contexts = s.map((x) => x.contextShare).filter((x): x is number => x !== null);
    const contextShare = contexts.length === s.length ? round3(mean(contexts)) : null;
    const codes = new Set(s.flatMap((x) => x.reasons));
    const reasons: Reason[] = REASON_CODES.filter((c) => codes.has(c)).map((code) => ({
        code,
        label: REASON_LABELS[code],
        values: (code === 'dayDrop'
            ? { openShare, bestDayShare }
            : { openShare, contextShare: contextShare ?? 0 }) as Record<string, number>,
    }));
    const b = { dayFrom: band.dayFrom, dayTo: band.dayTo, fromHour: band.fromHour, toHour: band.toHour };
    return {
        band: encodeWeekband(b),
        label: weekbandLabel(b),
        score: Math.round(mean(s.map((x) => x.score!))),
        reasons,
        ...b,
        slots: s.length,
        openMin: Math.min(...s.map((x) => x.offerOpen)),
        base: Math.max(...s.map((x) => x.offerBase)),
        openShare,
        bestDayShare,
        contextShare,
    };
}

export interface RankedBand {
    row: UncoveredBand;
    slots: readonly ScoredSlot[];
}

/** Uncovered slots merged into readable bands, most uncovered first (research R5). */
export function rankBands(slots: readonly ScoredSlot[]): RankedBand[] {
    return mergeDays(dayRuns(slots))
        .map((band) => ({ band, row: bandRow(band) }))
        .sort(
            (a, b) =>
                b.row.score - a.row.score ||
                b.row.slots - a.row.slots ||
                a.row.dayFrom - b.row.dayFrom ||
                a.row.fromHour - b.row.fromHour,
        )
        .map(({ band, row }, i) => ({ row: { rank: i + 1, ...row }, slots: band.slots }));
}
