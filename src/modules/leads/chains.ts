import type { Place } from '../../data/types.js';

/** Name key for chain detection: Unicode-normalized, lower case, spaces collapsed and trimmed. */
export function chainKey(name: string): string {
    return name.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Names that appear at least twice among all places (research R2): a heuristic, brands written
 * differently ("Farmacia Boots Carlo Erba", "Farmacia Boots San Babila") are not detected.
 */
export function findChainKeys(places: readonly Place[]): Set<string> {
    const counts = new Map<string, number>();
    for (const p of places) {
        const key = chainKey(p.name);
        counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return new Set([...counts].filter(([, n]) => n >= 2).map(([key]) => key));
}
