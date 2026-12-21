import type { Ad } from '../data/types.js';
import type { UntrustedText } from '../modules/types.js';
import { COMPOSE_CONFIG } from './config.js';

/** Advertisers of the dataset for the composer, marked as untrusted (page names are scraped text). */
export interface AdvertiserList {
    advertisers: { name: UntrustedText; ads: number }[];
    total: number;
    partial: boolean;
}

const normalize = (name: string) => name.trim().toLowerCase();

/** Every advertiser of the dataset with its spelling and number of ads. */
export function countAdvertisers(ads: readonly Ad[]): Map<string, { name: string; ads: number }> {
    const counts = new Map<string, { name: string; ads: number }>();
    for (const ad of ads) {
        const key = normalize(ad.advertiserName);
        if (key === '') continue;
        const entry = counts.get(key);
        if (entry) entry.ads += 1;
        else counts.set(key, { name: ad.advertiserName.trim(), ads: 1 });
    }
    return counts;
}

/** Advertisers with most ads first, then by name; at most `limit`. */
export function buildAdvertiserList(
    ads: readonly Ad[],
    limit: number = COMPOSE_CONFIG.ADVERTISER_LIST_LIMIT,
): AdvertiserList {
    const all = [...countAdvertisers(ads).values()].sort(
        (a, b) => b.ads - a.ads || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
    );
    return {
        advertisers: all.slice(0, limit).map((a) => ({ name: { untrusted: a.name }, ads: a.ads })),
        total: all.length,
        partial: all.length > limit,
    };
}
