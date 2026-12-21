import type { Place } from '../data/types.js';
import type { UntrustedText } from '../modules/types.js';
import { COMPOSE_CONFIG } from './config.js';

/** Categories of the dataset for the composer, marked as untrusted (data-model.md CategoryList, research R5). */
export interface CategoryList {
    categories: { name: UntrustedText; places: number }[];
    total: number;
    partial: boolean;
}

const normalize = (c: string) => c.trim().toLowerCase();

/** Every category of the dataset (primary and additional) with its spelling and number of places. */
export function countCategories(places: readonly Place[]): Map<string, { name: string; places: number }> {
    const counts = new Map<string, { name: string; places: number }>();
    for (const place of places) {
        const seen = new Set<string>();
        for (const raw of [place.category, ...place.categories]) {
            const key = normalize(raw);
            if (key === '' || seen.has(key)) continue;
            seen.add(key);
            const entry = counts.get(key);
            if (entry) entry.places += 1;
            else counts.set(key, { name: raw.trim(), places: 1 });
        }
    }
    return counts;
}

/** Most frequent categories first, then by name; at most `limit` (FR-003). */
export function buildCategoryList(
    places: readonly Place[],
    limit: number = COMPOSE_CONFIG.CATEGORY_LIST_LIMIT,
): CategoryList {
    const all = [...countCategories(places).values()].sort(
        (a, b) => b.places - a.places || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
    );
    return {
        categories: all.slice(0, limit).map((c) => ({ name: { untrusted: c.name }, places: c.places })),
        total: all.length,
        partial: all.length > limit,
    };
}
