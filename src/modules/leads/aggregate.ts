import type { Place } from '../../data/types.js';
import type { AggregateRow } from '../types.js';
import { MAX_CATEGORY_GROUPS } from './config.js';
import { GAP_LABELS } from './gaps.js';
import type { GapCode } from './params.js';
import type { Lead, LeadSelectionRow, LeadsMetric } from './schema.js';

/** Leads per evaluated gap; a lead can count under several gaps. */
export function byGap(leads: readonly Lead[], evaluable: readonly GapCode[]): AggregateRow[] {
    return evaluable.map((gap) => ({
        key: gap,
        label: GAP_LABELS[gap],
        count: leads.filter((l) => l.gaps.some((g) => g.code === gap)).length,
    }));
}

/**
 * Leads per primary category: the first MAX_CATEGORY_GROUPS by count (ties by name), the rest in "other".
 * Category names are scraped text: keys are positional (c1, c2, ...) and labels UntrustedText.
 */
export function byCategory(leads: readonly Lead[]): AggregateRow[] {
    const counts = new Map<string, number>();
    for (const l of leads) counts.set(l.category, (counts.get(l.category) ?? 0) + 1);
    const sorted = [...counts].sort(([a, x], [b, y]) => y - x || a.localeCompare(b, 'en'));
    const rows: AggregateRow[] = sorted
        .slice(0, MAX_CATEGORY_GROUPS)
        .map(([category, count], i) => ({ key: `c${i + 1}`, label: { untrusted: category }, count }));
    const other = sorted.slice(MAX_CATEGORY_GROUPS).reduce((total, [, count]) => total + count, 0);
    if (other > 0) rows.push({ key: 'other', label: 'Other categories', count: other });
    return rows;
}

/** The first `topK` leads with FR-021 fields only; scraped text as UntrustedText. */
export function selection(leads: readonly Lead[], topK: number): LeadSelectionRow[] {
    return leads.slice(0, topK).map((l) => ({
        rank: l.rank,
        name: { untrusted: l.name },
        category: { untrusted: l.category },
        score: l.score,
        gaps: l.gaps.map((g) => g.code),
        reviewsCount: l.reviewsCount,
        rating: l.rating,
    }));
}

export function metrics(
    places: readonly Place[],
    leads: readonly Lead[],
    excluded: { byCategory: number; byMinReviews: number },
): Record<LeadsMetric, number> {
    const withGap = (gap: GapCode) => leads.filter((l) => l.gaps.some((g) => g.code === gap)).length;
    return {
        placesAnalyzed: places.length,
        leadCount: leads.length,
        noWebsite: withGap('noWebsite'),
        unclaimed: withGap('unclaimed'),
        noPhone: withGap('noPhone'),
        noHours: withGap('noHours'),
        lowRating: withGap('lowRating'),
        withoutWebsiteShare: places.length === 0 ? 0 : places.filter((p) => p.website === null).length / places.length,
        noContact: leads.filter((l) => l.contact === 'none').length,
        possibleChains: leads.filter((l) => l.possibleChain).length,
        excludedByCategory: excluded.byCategory,
        excludedByMinReviews: excluded.byMinReviews,
        topScore: leads[0]?.score ?? 0,
    };
}
