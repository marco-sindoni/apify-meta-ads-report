/** Zone names from the scraped postal codes and neighborhoods (spec 007, research R6). */
import type { Place } from '../../data/types.js';

/** Most frequent non-null value (ties: alphabetical) and how many other distinct values there are. */
function mostFrequent(values: readonly (string | null)[]): { value: string; others: number } | undefined {
    const counts = new Map<string, number>();
    for (const v of values) if (v !== null) counts.set(v, (counts.get(v) ?? 0) + 1);
    const sorted = [...counts].sort(([a, x], [b, y]) => y - x || (a < b ? -1 : a > b ? 1 : 0));
    const first = sorted[0];
    return first ? { value: first[0], others: sorted.length - 1 } : undefined;
}

/** "20124", "20154 +1", "10309 · Charleston"; the grid reference when neither field is known. */
export function zoneLabel(places: readonly Place[], ref: string): string {
    const postal = mostFrequent(places.map((p) => p.postalCode));
    const neighborhood = mostFrequent(places.map((p) => p.neighborhood));
    const parts = [
        postal ? (postal.others > 0 ? `${postal.value} +${postal.others}` : postal.value) : undefined,
        neighborhood?.value,
    ].filter((p): p is string => p !== undefined);
    return parts.length > 0 ? parts.join(' · ') : ref;
}

/** Labels shared by several zones get their grid reference, e.g. "20124 +1 (C3)", so every row is told apart. */
export function disambiguateLabels<T extends { ref: string; label: string }>(zones: T[]): void {
    const counts = new Map<string, number>();
    for (const z of zones) counts.set(z.label, (counts.get(z.label) ?? 0) + 1);
    for (const z of zones) if ((counts.get(z.label) ?? 0) > 1 && z.label !== z.ref) z.label = `${z.label} (${z.ref})`;
}
