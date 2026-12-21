import type { CoverageField, DatasetProfile, Place } from '../../data/types.js';
import { categorySet, matchesCategories } from '../shared.js';
import type { ExploreParams, PresenceField } from './params.js';

/** Fields that can be missing on a place and make a filter fail (research R2). */
export type FilterField = 'rating' | 'reviewsCount' | 'claimed' | 'postalCode' | 'neighborhood';

export interface FilterOutcome {
    matched: Place[];
    /** Places left out because a filtered field had no value, per field (a place may count in several). */
    missing: Partial<Record<FilterField, number>>;
    /** Distinct places left out because of at least one missing value. */
    missingExcluded: number;
    /** Presence filters not applied because the field was collected for no place. */
    notCollected: PresenceField[];
}

/** Lower case, trimmed, inner spaces collapsed: how postal codes, neighborhoods and categories are compared. */
export const normalizeText = (s: string): string => s.trim().replace(/\s+/g, ' ').toLowerCase();

/** Lower case without accents (NFD, combining marks removed), for the name search. */
export const foldText = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const COVERAGE: Record<PresenceField, CoverageField> = {
    website: 'website',
    phone: 'phone',
    hours: 'hours',
    claimed: 'unclaimed',
};

const filled = (s: string | null) => s !== null && s.trim() !== '';

/** True/false when known, null when the place has no value for the field (only `claimed` can be unknown). */
export function presence(p: Place, field: PresenceField): boolean | null {
    switch (field) {
        case 'website':
            return filled(p.website);
        case 'phone':
            return filled(p.phone);
        case 'hours':
            return p.hours !== null;
        case 'claimed':
            return p.unclaimed === null ? null : !p.unclaimed;
    }
}

/** Applies every filter of the settings, all combined with "and" (spec FR-001, FR-002, research R2). */
export function filterPlaces(places: readonly Place[], params: ExploreParams, profile: DatasetProfile): FilterOutcome {
    const included = categorySet(params.categories);
    const excluded = categorySet(params.excludeCategories ?? []);
    const postal = new Set((params.postalCodes ?? []).map(normalizeText));
    const hoods = new Set((params.neighborhoods ?? []).map(normalizeText));
    const term = params.nameContains === undefined ? undefined : foldText(params.nameContains.trim());
    const collected = (f: PresenceField) => (profile.coverage[COVERAGE[f]] ?? 0) > 0;
    const notCollected = [...new Set([...(params.has ?? []), ...(params.lacks ?? [])])].filter((f) => !collected(f));
    const has = (params.has ?? []).filter(collected);
    const lacks = (params.lacks ?? []).filter(collected);

    const missing: Partial<Record<FilterField, number>> = {};
    let missingExcluded = 0;
    const matched: Place[] = [];

    for (const p of places) {
        let pass = true;
        const gaps = new Set<FilterField>();
        const check = (ok: boolean) => {
            if (!ok) pass = false;
        };
        const known = <T>(value: T | null, field: FilterField, test: (v: T) => boolean) => {
            if (value === null) {
                gaps.add(field);
                pass = false;
            } else check(test(value));
        };

        if (included.size > 0) check(matchesCategories(p, included));
        if (excluded.size > 0) check(!matchesCategories(p, excluded));
        const atLeast = params.rating?.atLeast;
        const below = params.rating?.below;
        if (atLeast !== undefined || below !== undefined) {
            known(
                p.rating,
                'rating',
                (r) => (atLeast === undefined || r >= atLeast) && (below === undefined || r < below),
            );
        }
        const rMin = params.reviews?.atLeast;
        const rMax = params.reviews?.below;
        if (rMin !== undefined || rMax !== undefined) {
            known(
                p.reviewsCount,
                'reviewsCount',
                (n) => (rMin === undefined || n >= rMin) && (rMax === undefined || n < rMax),
            );
        }
        for (const [list, wanted] of [
            [has, true],
            [lacks, false],
        ] as const) {
            for (const field of list) {
                const value = presence(p, field);
                if (value === null) {
                    gaps.add('claimed');
                    pass = false;
                } else check(value === wanted);
            }
        }
        if (postal.size > 0) known(p.postalCode, 'postalCode', (v) => postal.has(normalizeText(v)));
        if (hoods.size > 0) known(p.neighborhood, 'neighborhood', (v) => hoods.has(normalizeText(v)));
        if (term !== undefined) check(foldText(p.name).includes(term));

        if (pass) matched.push(p);
        else if (gaps.size > 0) {
            missingExcluded += 1;
            for (const g of gaps) missing[g] = (missing[g] ?? 0) + 1;
        }
    }
    return { matched, missing, missingExcluded, notCollected };
}
