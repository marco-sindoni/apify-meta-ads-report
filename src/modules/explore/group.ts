import type { DatasetProfile, Place } from '../../data/types.js';
import { EXPLORE } from './config.js';
import { normalizeText, presence } from './filter.js';
import type { GroupBy, GroupSort, PresenceField } from './params.js';
import { GROUP_LABELS, type GroupLabelCode, type GroupRow } from './schema.js';
import { compareGroups, type Order } from './sort.js';

interface GroupKey {
    key: string;
    code: GroupLabelCode | null;
    label: string;
}

const round2 = (x: number) => Math.round(x * 100) / 100;
const round3 = (x: number) => Math.round(x * 1000) / 1000;

export function median(values: readonly number[]): number | null {
    if (values.length === 0) return null;
    const s = [...values].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

const band = <T extends { from: number }>(bands: readonly T[], value: number): T =>
    [...bands].reverse().find((b) => value >= b.from) ?? bands[0]!;

const fixed = (code: GroupLabelCode): GroupKey => ({ key: code, code, label: GROUP_LABELS[code] });
const YES = fixed('yes');
const NO = fixed('no');

/** Scraped value as a group: keyed by its normalized form, prefixed so it never matches a fixed code. */
const scraped = (value: string | null): GroupKey | null => {
    if (value === null || value.trim() === '') return null;
    return { key: `v:${normalizeText(value)}`, code: null, label: value.trim() };
};

const PRESENCE_COVERAGE = { website: 'website', phone: 'phone', claimed: 'unclaimed' } as const;

/** The group of a place for a grouping, null when the place has no value (research R3). */
export function groupOf(p: Place, groupBy: Exclude<GroupBy, 'none'>, profile: DatasetProfile): GroupKey | null {
    switch (groupBy) {
        case 'category':
            return scraped(p.category);
        case 'postalCode':
            return scraped(p.postalCode);
        case 'neighborhood':
            return scraped(p.neighborhood);
        case 'ratingBand': {
            if (p.rating === null) return null;
            const b = band(EXPLORE.RATING_BANDS, p.rating);
            return fixed(b.code);
        }
        case 'reviewsBand': {
            if (p.reviewsCount === null) return null;
            const b = band(EXPLORE.REVIEW_BANDS, p.reviewsCount);
            return fixed(b.code);
        }
        case 'website':
        case 'phone':
        case 'claimed': {
            if ((profile.coverage[PRESENCE_COVERAGE[groupBy]] ?? 0) === 0) return null;
            const value = presence(p, groupBy as PresenceField);
            return value === null ? null : value ? YES : NO;
        }
    }
}

/** Indicators of a set of places (spec FR-005); shares on known values, null without values. */
export function indicators(places: readonly Place[], total: number, profile: DatasetProfile) {
    const ratings = places.map((p) => p.rating).filter((r): r is number => r !== null);
    const reviews = places.map((p) => p.reviewsCount).filter((r): r is number => r !== null);
    const claimed = places.map((p) => presence(p, 'claimed')).filter((c): c is boolean => c !== null);
    const websiteCollected = (profile.coverage.website ?? 0) > 0;
    const med = median(reviews);
    return {
        count: places.length,
        share: total > 0 ? round3(places.length / total) : 0,
        avgRating: ratings.length > 0 ? round2(ratings.reduce((a, b) => a + b, 0) / ratings.length) : null,
        totalReviews: reviews.reduce((a, b) => a + b, 0),
        medianReviews: med === null ? null : round2(med),
        websiteShare:
            websiteCollected && places.length > 0
                ? round3(places.filter((p) => presence(p, 'website') === true).length / places.length)
                : null,
        claimedShare: claimed.length > 0 ? round3(claimed.filter(Boolean).length / claimed.length) : null,
        fewPlaces: places.length < EXPLORE.FEW_PLACES,
    };
}

export interface GroupOutcome {
    rows: GroupRow[];
    /** Places of each row, same order, for the aggregate. */
    notGiven: number;
    smallExcluded: { groups: number; places: number };
    merged: number;
}

/**
 * Groups the matched places (spec FR-004–FR-008): ranked groups, then `notGiven`, then `others` beyond
 * MAX_GROUPS. Groups under `minGroupSize` are dropped and counted.
 */
export function groupPlaces(
    matched: readonly Place[],
    groupBy: Exclude<GroupBy, 'none'>,
    sort: GroupSort,
    order: Order,
    minGroupSize: number,
    profile: DatasetProfile,
): GroupOutcome {
    const total = matched.length;
    const buckets = new Map<string, { key: GroupKey; places: Place[]; spellings: Map<string, number> }>();
    const missing: Place[] = [];
    for (const p of matched) {
        const g = groupOf(p, groupBy, profile);
        if (g === null) {
            missing.push(p);
            continue;
        }
        const bucket = buckets.get(g.key) ?? { key: g, places: [] as Place[], spellings: new Map<string, number>() };
        bucket.places.push(p);
        bucket.spellings.set(g.label, (bucket.spellings.get(g.label) ?? 0) + 1);
        buckets.set(g.key, bucket);
    }

    const row = (key: GroupKey, places: readonly Place[]): GroupRow => ({
        rank: null,
        key: key.key,
        code: key.code,
        label: key.label,
        ...indicators(places, total, profile),
    });
    // Scraped labels: the most frequent spelling, ties alphabetical.
    const labelOf = (b: { key: GroupKey; spellings: Map<string, number> }): GroupKey => {
        if (b.key.code !== null) return b.key;
        const [best] = [...b.spellings.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0], 'en'));
        return { ...b.key, label: best![0] };
    };

    const all = [...buckets.values()];
    const kept = all.filter((b) => b.places.length >= minGroupSize);
    const dropped = all.filter((b) => b.places.length < minGroupSize);
    const ranked = kept.map((b) => ({ row: row(labelOf(b), b.places), places: b.places }));
    ranked.sort((a, b) => compareGroups(sort, order)(a.row, b.row));

    const head = ranked.slice(0, EXPLORE.MAX_GROUPS);
    const tail = ranked.slice(EXPLORE.MAX_GROUPS);
    const rows: GroupRow[] = head.map((r, i) => ({ ...r.row, rank: i + 1 }));
    if (missing.length > 0) rows.push(row(fixed('notGiven'), missing));
    if (tail.length > 0)
        rows.push(
            row(
                fixed('others'),
                tail.flatMap((r) => r.places),
            ),
        );

    return {
        rows,
        notGiven: missing.length,
        smallExcluded: { groups: dropped.length, places: dropped.reduce((n, b) => n + b.places.length, 0) },
        merged: tail.length,
    };
}
