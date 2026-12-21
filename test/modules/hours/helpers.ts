import type { DayHours, WeekHours } from '../../../src/data/types.js';
import { HoursParamsSchema, type HoursParams } from '../../../src/modules/hours/params.js';

export const hoursParams = (p: Record<string, unknown> = {}): HoursParams => HoursParamsSchema.parse(p);

/** Open from `from` to `to` (hours, `to` up to 24). */
export const openDay = (from: number, to: number): DayHours => ({
    status: 'open',
    intervals: [{ start: from * 60, end: to * 60 }],
});
export const CLOSED: DayHours = { status: 'closed' };

/** Same day every day, with per-day overrides (0 = Monday). */
export const weekOf = (day: DayHours, overrides: Record<number, DayHours> = {}): WeekHours =>
    Array.from({ length: 7 }, (_, d) => overrides[d] ?? day);
