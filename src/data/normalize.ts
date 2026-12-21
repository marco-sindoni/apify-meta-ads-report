import { parseWeekHoursDetailed } from './hours/parse-week.js';
import { detectRowLanguage } from './language.js';
import { RawPlaceSchema, type RawPlace } from './raw-schema.js';
import type { Language, Place, WeekHours } from './types.js';

export interface NormalizeOptions {
    /** Dataset language, used for rows whose own language is unknown or unsupported. */
    language: Language;
    maxPlaces?: number;
}

/** Per-place facts about opening hours that the quality report needs but `Place` does not carry. */
export interface HoursDiagnostics {
    placesWithUnknownDays: number;
    placesWithRepeatedDays: number;
    /** Distinct non-empty unparsed texts, in order of appearance. */
    unknownTexts: string[];
}

export interface NormalizeResult {
    places: Place[];
    rowsRead: number;
    rowsValid: number;
    rowsInvalid: number;
    excluded: { permanentlyClosed: number; temporarilyClosed: number; duplicates: number };
    truncatedByLimit: number;
    hours: HoursDiagnostics;
}

const nonEmpty = (s: string | null | undefined): string | null => (typeof s === 'string' && s !== '' ? s : null);

/** Verbatim text, or null when missing or only whitespace (spec 007, zone names). */
const nonBlank = (s: string | null | undefined): string | null => (typeof s === 'string' && s.trim() !== '' ? s : null);

/** Keeps a link only when it is an absolute http/https URL (spec 006, places.json). */
function httpUrl(s: string | null | undefined): string | null {
    const value = nonEmpty(s);
    if (value === null) return null;
    try {
        const { protocol } = new URL(value);
        return protocol === 'http:' || protocol === 'https:' ? value : null;
    } catch {
        return null;
    }
}

interface PlaceWithDiagnostics {
    place: Place;
    unknownTexts: string[];
    hasUnknownDay: boolean;
    hasRepeatedDay: boolean;
}

function toPlace(row: RawPlace, datasetLanguage: Language): PlaceWithDiagnostics {
    const rowLanguage = detectRowLanguage(row);
    const language = rowLanguage === 'it' || rowLanguage === 'en' ? rowLanguage : datasetLanguage;
    const unknownTexts: string[] = [];
    let hasUnknownDay = false;
    let hasRepeatedDay = false;

    const week = (entries: readonly { day: string; hours: string }[]): WeekHours => {
        const parsed = parseWeekHoursDetailed(entries, language);
        for (const day of parsed.week) {
            if (day.status !== 'unknown') continue;
            hasUnknownDay = true;
            if (day.raw !== '') unknownTexts.push(day.raw);
        }
        if (parsed.repeatedDays.length > 0) hasRepeatedDay = true;
        return parsed.week;
    };

    const d = row.reviewsDistribution;
    const serviceHours: Record<string, WeekHours> = {};
    for (const [service, entries] of Object.entries(row.additionalOpeningHours ?? {})) {
        if (entries.length > 0) serviceHours[service] = week(entries);
    }
    const attributes: Record<string, Record<string, boolean>> = {};
    for (const [section, list] of Object.entries(row.additionalInfo ?? {})) {
        attributes[section] = Object.assign({}, ...list) as Record<string, boolean>;
    }

    const place: Place = {
        id: row.placeId,
        name: row.title,
        category: row.categoryName,
        categories: row.categories ?? [],
        location: { lat: row.location.lat, lng: row.location.lng },
        rating: row.totalScore ?? null,
        reviewsCount: row.reviewsCount ?? null,
        reviewsDistribution: d ? [d.oneStar, d.twoStar, d.threeStar, d.fourStar, d.fiveStar] : null,
        website: nonEmpty(row.website),
        phone: nonEmpty(row.phone),
        unclaimed: row.claimThisBusiness ?? null,
        hours: row.openingHours && row.openingHours.length > 0 ? week(row.openingHours) : null,
        serviceHours,
        attributes,
        hasReviewTexts: (row.reviews ?? []).some((r) => typeof r.text === 'string' && r.text.trim() !== ''),
        address: nonEmpty(row.address),
        mapsUrl: httpUrl(row.url),
        postalCode: nonBlank(row.postalCode),
        neighborhood: nonBlank(row.neighborhood),
    };
    return { place, unknownTexts, hasUnknownDay, hasRepeatedDay };
}

/**
 * Maps valid rows to places (FR-014): skips invalid rows (FR-017), excludes closed places (FR-015),
 * drops duplicate placeIds keeping the first (FR-016), and keeps at most `maxPlaces` (FR-018).
 * Strings are copied verbatim (FR-019).
 */
export function normalizeRows(rows: readonly unknown[], options: NormalizeOptions): NormalizeResult {
    const excluded = { permanentlyClosed: 0, temporarilyClosed: 0, duplicates: 0 };
    const seen = new Set<string>();
    const kept: RawPlace[] = [];
    let rowsInvalid = 0;

    for (const row of rows) {
        const parsed = RawPlaceSchema.safeParse(row);
        if (!parsed.success) {
            rowsInvalid++;
            continue;
        }
        const raw = parsed.data;
        if (raw.permanentlyClosed) excluded.permanentlyClosed++;
        else if (raw.temporarilyClosed) excluded.temporarilyClosed++;
        else if (seen.has(raw.placeId)) excluded.duplicates++;
        else {
            seen.add(raw.placeId);
            kept.push(raw);
        }
    }

    const limit = options.maxPlaces ?? Infinity;
    const limited = kept.length > limit ? kept.slice(0, Math.max(0, limit)) : kept;
    const hours: HoursDiagnostics = { placesWithUnknownDays: 0, placesWithRepeatedDays: 0, unknownTexts: [] };
    const unknownSet = new Set<string>();
    const places = limited.map((raw) => {
        const r = toPlace(raw, options.language);
        if (r.hasUnknownDay) hours.placesWithUnknownDays++;
        if (r.hasRepeatedDay) hours.placesWithRepeatedDays++;
        for (const t of r.unknownTexts) {
            if (!unknownSet.has(t)) {
                unknownSet.add(t);
                hours.unknownTexts.push(t);
            }
        }
        return r.place;
    });

    return {
        places,
        rowsRead: rows.length,
        rowsValid: rows.length - rowsInvalid,
        rowsInvalid,
        excluded,
        truncatedByLimit: kept.length - limited.length,
        hours,
    };
}
