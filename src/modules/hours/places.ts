import type { Place } from '../../data/types.js';
import { HOURS } from './config.js';
import type { RankedBand } from './bands.js';
import type { Coverer, PlaceHours } from './schema.js';
import { DAYS, HOURS_PER_DAY, isOpen, knownDay, minutesOpen } from './week.js';

const SUNDAY = 6;

/** Weekly hours and flags of one place (research R8, data-model.md PlaceHours). */
export function placeHours(p: Place, bands: readonly RankedBand[]): PlaceHours {
    const known = Array.from({ length: DAYS }, (_, d) => knownDay(p, d));
    const anyKnown = known.some(Boolean);
    let minutes = 0;
    for (let d = 0; d < DAYS; d++) {
        if (!known[d]) continue;
        for (let h = 0; h < HOURS_PER_DAY; h++) minutes += minutesOpen(p.hours![d]!, h);
    }
    let sundayMinutes = 0;
    if (known[SUNDAY]) for (let h = 0; h < HOURS_PER_DAY; h++) sundayMinutes += minutesOpen(p.hours![SUNDAY]!, h);
    const bandsCovered = bands.filter((b) => b.slots.some((s) => isOpen(p, s.day, s.hour))).length;
    return {
        id: p.id,
        weeklyHours: anyKnown ? Math.round((minutes / 60) * 10) / 10 : null,
        hoursComplete: known.every(Boolean),
        sunday: known[SUNDAY] ? sundayMinutes >= HOURS.OPEN_MINUTES : null,
        late: anyKnown ? Array.from({ length: DAYS }, (_, d) => isOpen(p, d, HOURS.LATE_HOUR)).some(Boolean) : null,
        allDay: anyKnown ? (p.hours ?? []).some((d) => d.status === 'open24h') : null,
        bandsCovered,
    };
}

/** Offer places open in at least one uncovered band, most bands first (data-model.md Coverer). */
export function coverers(offer: readonly Place[], hours: ReadonlyMap<string, PlaceHours>): Coverer[] {
    return offer
        .map((p) => ({ p, h: hours.get(p.id)! }))
        .filter(({ h }) => h.bandsCovered > 0)
        .sort(
            (a, b) =>
                b.h.bandsCovered - a.h.bandsCovered ||
                (b.h.weeklyHours ?? 0) - (a.h.weeklyHours ?? 0) ||
                a.p.name.localeCompare(b.p.name, 'en') ||
                a.p.id.localeCompare(b.p.id, 'en'),
        )
        .slice(0, HOURS.MAX_COVERERS)
        .map(({ p, h }) => ({
            name: p.name,
            category: p.category,
            bandsCovered: h.bandsCovered,
            weeklyHours: h.weeklyHours,
            sunday: h.sunday === true,
            late: h.late === true,
            allDay: h.allDay === true,
            rating: p.rating,
            reviewsCount: p.reviewsCount,
            lat: p.location.lat,
            lng: p.location.lng,
            id: p.id,
        }));
}
