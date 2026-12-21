import { CHAIN_PENALTY, DEMAND_CAP_REVIEWS, DEMAND_WEIGHT, GAP_SATURATION, GAP_WEIGHTS } from './config.js';
import type { GapCode } from './params.js';

/** Demand 0-1 from the review count, on a log scale capped at DEMAND_CAP_REVIEWS (research R1). */
export function demand(reviewsCount: number | null): number {
    const reviews = Math.max(0, reviewsCount ?? 0);
    return Math.min(1, Math.log10(1 + reviews) / Math.log10(1 + DEMAND_CAP_REVIEWS));
}

/** Gap component 0-1: sum of the gap weights, saturating at GAP_SATURATION. */
export function gapComponent(gaps: readonly GapCode[]): number {
    const sum = gaps.reduce((total, gap) => total + GAP_WEIGHTS[gap], 0);
    return Math.min(1, sum / GAP_SATURATION);
}

/** Priority score, integer 0-100. */
export function leadScore(reviewsCount: number | null, gaps: readonly GapCode[], possibleChain: boolean): number {
    const base = Math.round(100 * (DEMAND_WEIGHT * demand(reviewsCount) + (1 - DEMAND_WEIGHT) * gapComponent(gaps)));
    return Math.max(0, base - (possibleChain ? CHAIN_PENALTY : 0));
}

interface Rankable {
    score: number;
    reviewsCount: number | null;
    name: string;
    id: string;
}

/** Score descending, then reviews descending (null = 0), then name, then id (data-model.md Ordine). */
export function compareLeads(a: Rankable, b: Rankable): number {
    return (
        b.score - a.score ||
        (b.reviewsCount ?? 0) - (a.reviewsCount ?? 0) ||
        a.name.localeCompare(b.name, 'en') ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    );
}
