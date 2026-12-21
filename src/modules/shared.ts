import { z } from 'zod';
import type { Ad } from '../data/types.js';
import type { AggregateRow, UntrustedText } from './types.js';

/** Advertiser filter shared by the modules: same schema everywhere, so structured output gets one entry. */
export const AdvertisersParamSchema = z
    .array(z.string().trim().min(1).max(120))
    .max(10)
    .default([])
    .describe('Only ads of these advertisers (page names from the "advertisers" list, case-insensitive); empty = all');

/** Description of `topK`, identical in every module so the structured output schema has a single entry. */
export const TOP_K_DESCRIPTION = 'Rows in the selection for the composer';

export const TopKParamSchema = z.number().int().min(1).max(25).default(10).describe(TOP_K_DESCRIPTION);

/** Filters ads by advertiser names (case-insensitive); an empty list keeps all. */
export function byAdvertisers(ads: readonly Ad[], names: readonly string[]): Ad[] {
    if (names.length === 0) return [...ads];
    const wanted = new Set(names.map((n) => n.trim().toLowerCase()));
    return ads.filter((a) => wanted.has(a.advertiserName.trim().toLowerCase()));
}

export const untrusted = (s: string): UntrustedText => ({ untrusted: s });

/** First `max` characters of a text, on a word boundary, with an ellipsis. */
export function excerpt(text: string | null, max = 160): string | null {
    if (text === null) return null;
    const flat = text.replace(/\s+/g, ' ').trim();
    if (flat.length <= max) return flat;
    const cut = flat.slice(0, max - 1);
    const space = cut.lastIndexOf(' ');
    return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

export function median(values: readonly number[]): number {
    if (values.length === 0) return 0;
    const s = [...values].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

export const round = (x: number, digits = 3) => Math.round(x * 10 ** digits) / 10 ** digits;

export const share = (part: number, whole: number) => (whole === 0 ? 0 : round(part / whole));

/** Most frequent value (ties: first seen), or null. */
export function mode<T>(values: readonly (T | null)[]): T | null {
    const counts = new Map<T, number>();
    for (const v of values) if (v !== null) counts.set(v, (counts.get(v) ?? 0) + 1);
    let best: T | null = null;
    let bestCount = 0;
    for (const [v, c] of counts) {
        if (c > bestCount) {
            best = v;
            bestCount = c;
        }
    }
    return best;
}

/** Counts per key, sorted by count desc then key; label from `label`. */
export function countBy(
    keys: readonly string[],
    label: (key: string) => string | UntrustedText = (k) => k,
): AggregateRow[] {
    const counts = new Map<string, number>();
    for (const k of keys) counts.set(k, (counts.get(k) ?? 0) + 1);
    return [...counts]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([key, count]) => ({ key, label: label(key), count }));
}

/** Advertisers in order of ad count (desc), then name: the order of every per-advertiser table. */
export function advertiserOrder(ads: readonly Ad[]): { id: string; name: string; ads: Ad[] }[] {
    const groups = new Map<string, { id: string; name: string; ads: Ad[] }>();
    for (const a of ads) {
        const g = groups.get(a.advertiserId) ?? { id: a.advertiserId, name: a.advertiserName, ads: [] };
        g.ads.push(a);
        groups.set(a.advertiserId, g);
    }
    return [...groups.values()].sort((x, y) => y.ads.length - x.ads.length || x.name.localeCompare(y.name));
}

/** Days between an ISO date and a moment, whole days, never negative. */
export function daysBefore(isoDate: string, moment: string): number {
    return Math.max(0, Math.floor((Date.parse(moment) - Date.parse(isoDate)) / 86_400_000));
}

const UntrustedTextSchema = z.strictObject({ untrusted: z.string() });
export const UntrustedSchema = UntrustedTextSchema;
export const AggregateRowSchema = z.strictObject({
    key: z.string(),
    label: z.union([z.string(), UntrustedTextSchema]),
    count: z.number().int().min(0),
});
export const NoteSchema = z.strictObject({
    code: z.string(),
    message: z.string(),
    values: z.record(z.string(), z.union([z.number(), z.string()])).optional(),
});
