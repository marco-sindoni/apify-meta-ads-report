import { HOURS } from './config.js';
import type { ReasonCode } from './schema.js';
import { DAYS, HOURS_PER_DAY, shareOf, type WeekCount } from './week.js';

/** One hour of the week with its figures and, when scored, its score (research R3, R4). */
export interface ScoredSlot {
    day: number;
    hour: number;
    offerOpen: number;
    offerBase: number;
    offerShare: number | null;
    contextOpen: number | null;
    contextShare: number | null;
    /** Highest offer share at the same hour over the week. */
    bestDayShare: number;
    active: boolean;
    /** Null when not active, not readable that day, or outside the requested days and hours. */
    score: number | null;
    reasons: ReasonCode[];
}

export interface ScoreOptions {
    /** Null outside context mode. */
    context: WeekCount | null;
    /** Days allowed in the ranking (empty = all). */
    days: readonly number[];
    fromHour: number;
    toHour: number;
}

/** Scores the 168 slots, Monday 0 … Sunday 23. */
export function scoreWeek(offer: WeekCount, options: ScoreOptions): ScoredSlot[] {
    const { context } = options;
    const allowedDays = new Set(options.days.length > 0 ? options.days : [0, 1, 2, 3, 4, 5, 6]);
    const slots: ScoredSlot[] = [];
    for (let day = 0; day < DAYS; day++) {
        for (let hour = 0; hour < HOURS_PER_DAY; hour++) {
            let bestDayShare = 0;
            for (let d = 0; d < DAYS; d++) bestDayShare = Math.max(bestDayShare, shareOf(offer, d, hour) ?? 0);
            const offerShare = shareOf(offer, day, hour);
            const contextShare = context ? shareOf(context, day, hour) : null;
            const contextActive = contextShare !== null && contextShare >= HOURS.ACTIVE_SHARE;
            const active = bestDayShare >= HOURS.ACTIVE_SHARE || contextActive;
            const ranked = allowedDays.has(day) && hour >= options.fromHour && hour < options.toHour;

            let score: number | null = null;
            const reasons: ReasonCode[] = [];
            if (active && ranked && offerShare !== null) {
                const daySignal = bestDayShare > 0 ? Math.max(0, 1 - offerShare / bestDayShare) : 0;
                const contextSignal = contextActive ? Math.max(0, 1 - offerShare / contextShare) : 0;
                const weightedDay = HOURS.WEIGHTS.day * daySignal;
                const weightedContext = HOURS.WEIGHTS.context * contextSignal;
                score = Math.min(100, Math.round(100 * Math.max(weightedDay, weightedContext)));
                if (100 * weightedDay >= HOURS.UNCOVERED_MIN) reasons.push('dayDrop');
                if (100 * weightedContext >= HOURS.UNCOVERED_MIN) reasons.push('contextDrop');
            }
            slots.push({
                day,
                hour,
                offerOpen: offer.open[day]![hour]!,
                offerBase: offer.base[day]!,
                offerShare,
                contextOpen: context ? context.open[day]![hour]! : null,
                contextShare,
                bestDayShare,
                active,
                score,
                reasons,
            });
        }
    }
    return slots;
}

export const isUncovered = (s: ScoredSlot): boolean => s.score !== null && s.score >= HOURS.UNCOVERED_MIN;
