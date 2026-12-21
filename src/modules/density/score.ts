/** Zone figures, signals, score, reasons and order (spec 007, research R4). Pure. */
import type { Place } from '../../data/types.js';
import { DENSITY } from './config.js';
import type { Reason, ReasonCode } from './schema.js';

export interface ZoneFigures {
    offer: number;
    context: number;
    /** Reviews of the offer places. */
    reviews: number;
    reviewsPerPlace: number | null;
    avgRating: number | null;
}

export interface AreaContext {
    /** Context mode: searched categories given and enough other places (research R4). */
    contextMode: boolean;
    /** Offer places / all places of the area. */
    areaShare: number;
    /** Median reviews per offer place over the judgeable zones with offer ≥ MIN_DEMAND_OFFER. */
    areaMedian: number;
}

export const REASON_LABELS: Record<ReasonCode, string> = {
    noOffer: 'None of the searched category among the places of the zone',
    lowShare: 'Searched category under-represented compared with the area',
    highDemand: 'Many reviews per place compared with the area',
};

const round = (x: number, digits: number) => Math.round(x * 10 ** digits) / 10 ** digits;
const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi);

export function zoneFigures(members: readonly Place[], isOffer: (p: Place) => boolean): ZoneFigures {
    const offerPlaces = members.filter(isOffer);
    const reviews = offerPlaces.reduce((s, p) => s + Math.max(p.reviewsCount ?? 0, 0), 0);
    const ratings = offerPlaces.map((p) => p.rating).filter((r): r is number => r !== null);
    return {
        offer: offerPlaces.length,
        context: members.length - offerPlaces.length,
        reviews,
        reviewsPerPlace: offerPlaces.length > 0 ? round(reviews / offerPlaces.length, 1) : null,
        avgRating: ratings.length > 0 ? round(ratings.reduce((s, r) => s + r, 0) / ratings.length, 2) : null,
    };
}

export const isJudgeable = (f: ZoneFigures): boolean => f.offer + f.context >= DENSITY.MIN_ZONE_PLACES;

/** Demand 0–1: log2 of reviews per place against the area median, clamped; neutral 0.5 without evidence. */
export function demandSignal(f: ZoneFigures, areaMedian: number): number {
    if (f.offer < DENSITY.MIN_DEMAND_OFFER || areaMedian <= 0 || f.reviewsPerPlace === null) return 0.5;
    const c = DENSITY.DEMAND_LOG_CLAMP;
    const ratio = Math.max(f.reviewsPerPlace, 1e-9) / areaMedian;
    return (clamp(Math.log2(ratio), -c, c) + c) / (2 * c);
}

/** Scarcity 0–1: how far the zone share of the searched category is below the area share; 1 with no offer. */
export function scarcitySignal(f: ZoneFigures, areaShare: number): number {
    if (f.offer === 0) return 1;
    if (areaShare <= 0) return 0;
    return clamp(1 - f.offer / (f.offer + f.context) / areaShare, 0, 1);
}

export interface ZoneScore {
    score: number;
    reasons: Reason[];
}

export function scoreZone(f: ZoneFigures, area: AreaContext): ZoneScore {
    const d = demandSignal(f, area.areaMedian);
    const reasons: Reason[] = [];
    let score: number;
    if (area.contextMode) {
        const s = scarcitySignal(f, area.areaShare);
        score = Math.round(100 * (DENSITY.WEIGHTS.demand * d + DENSITY.WEIGHTS.scarcity * s));
        if (f.offer === 0) {
            reasons.push({ code: 'noOffer', label: REASON_LABELS.noOffer, values: { context: f.context } });
        } else if (s >= DENSITY.LOW_SHARE_S) {
            reasons.push({
                code: 'lowShare',
                label: REASON_LABELS.lowShare,
                values: {
                    offer: f.offer,
                    context: f.context,
                    zoneShare: round(f.offer / (f.offer + f.context), 3),
                    areaShare: round(area.areaShare, 3),
                },
            });
        }
    } else {
        score = Math.round(100 * d);
    }
    if (d >= DENSITY.HIGH_DEMAND_D && f.reviewsPerPlace !== null) {
        reasons.push({
            code: 'highDemand',
            label: REASON_LABELS.highDemand,
            values: { offer: f.offer, reviewsPerPlace: f.reviewsPerPlace, areaMedian: round(area.areaMedian, 1) },
        });
    }
    return { score, reasons };
}

export interface Orderable {
    score: number;
    reviews: number;
    places: number;
    /** Grid position: row from north, then column. */
    row: number;
    col: number;
}

/** Score desc, then zone reviews desc, then grid position (FR-012). */
export const compareZones = (a: Orderable, b: Orderable): number =>
    b.score - a.score || b.reviews - a.reviews || a.row - b.row || a.col - b.col;
