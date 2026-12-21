/**
 * A time band of the week as one integer, so it can travel as a number through placeholders and table cells
 * (spec 008, research R6): `dayFrom·10⁶ + dayTo·10⁴ + fromHour·10² + toHour`. Days 0 = Monday … 6 = Sunday;
 * `toHour` goes past 24 (up to 30) when the band continues after midnight. No imports: shared with the page.
 */
export interface Weekband {
    dayFrom: number;
    dayTo: number;
    fromHour: number;
    toHour: number;
}

export const MAX_BAND_HOUR = 30;

const isInt = (x: number, min: number, max: number) => Number.isInteger(x) && x >= min && x <= max;

export function isValidWeekband(b: Weekband): boolean {
    return (
        isInt(b.dayFrom, 0, 6) &&
        isInt(b.dayTo, 0, 6) &&
        b.dayFrom <= b.dayTo &&
        isInt(b.fromHour, 0, 23) &&
        isInt(b.toHour, 1, MAX_BAND_HOUR) &&
        b.fromHour < b.toHour
    );
}

export function encodeWeekband(b: Weekband): number {
    if (!isValidWeekband(b)) throw new Error(`Invalid time band ${JSON.stringify(b)}`);
    return b.dayFrom * 1_000_000 + b.dayTo * 10_000 + b.fromHour * 100 + b.toHour;
}

/** Null for anything that is not a valid encoded band. */
export function decodeWeekband(value: unknown): Weekband | null {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) return null;
    const b = {
        dayFrom: Math.floor(value / 1_000_000),
        dayTo: Math.floor(value / 10_000) % 100,
        fromHour: Math.floor(value / 100) % 100,
        toHour: value % 100,
    };
    return isValidWeekband(b) ? b : null;
}

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Fixed English label for agents and the run summary: "Mon-Fri 20-24", "Sat 22-2". */
export function weekbandLabel(b: Weekband): string {
    const days = b.dayFrom === b.dayTo ? DAY_NAMES[b.dayFrom] : `${DAY_NAMES[b.dayFrom]}-${DAY_NAMES[b.dayTo]}`;
    const end = b.toHour > 24 ? b.toHour - 24 : b.toHour;
    return `${days} ${b.fromHour}-${end}`;
}
