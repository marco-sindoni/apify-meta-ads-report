import type { Place } from '../../data/types.js';
import { defineModule, type ModuleContext, type ModuleResult, type Note, type NumberFormat } from '../types.js';
import * as aggregate from './aggregate.js';
import { chainKey, findChainKeys } from './chains.js';
import { findGaps, GAP_LABELS, gapFieldOf, splitEvaluable } from './gaps.js';
import { categorySet, matchesCategories } from '../shared.js';
import { LeadsParamsSchema, type LeadsParams } from './params.js';
import { LEADS_METRICS, LeadsResultSchema, type Contact, type Lead } from './schema.js';
import { compareLeads, leadScore } from './score.js';

function contactOf(p: Place): Contact {
    if (p.phone !== null) return 'phone';
    if (p.website !== null) return 'website';
    return 'none';
}

/** Ranks places with weak online presence by demand and gaps (spec 003, US1/US3/US4). Pure and deterministic. */
export function runLeads(places: readonly Place[], params: LeadsParams, ctx: ModuleContext): ModuleResult {
    const notes: Note[] = [];
    const { evaluable, notEvaluable } = splitEvaluable(params.gaps, ctx.profile);
    for (const gap of notEvaluable) {
        notes.push({
            code: 'gap-not-evaluable',
            message: `Gap "${GAP_LABELS[gap]}" was not evaluated: the field "${gapFieldOf(gap)}" was not collected for any place.`,
            values: { gap, field: gapFieldOf(gap) },
        });
    }

    const chains = findChainKeys(places);
    const wanted = categorySet(params.categories);
    const inCategory = places.filter((p) => matchesCategories(p, wanted));
    const candidates = inCategory.filter((p) => (p.reviewsCount ?? 0) >= params.minReviews);

    const unranked: Omit<Lead, 'rank'>[] = [];
    for (const p of candidates) {
        const gaps = findGaps(p, evaluable);
        if (gaps.length === 0) continue;
        const possibleChain = chains.has(chainKey(p.name));
        unranked.push({
            id: p.id,
            name: p.name,
            category: p.category,
            rating: p.rating,
            reviewsCount: p.reviewsCount,
            score: leadScore(
                p.reviewsCount,
                gaps.map((g) => g.code),
                possibleChain,
            ),
            gaps,
            contact: contactOf(p),
            phone: p.phone,
            website: p.website,
            possibleChain,
            lat: p.location.lat,
            lng: p.location.lng,
        });
    }
    const leads: Lead[] = unranked.sort(compareLeads).map((l, i) => ({ rank: i + 1, ...l }));

    if (wanted.size > 0 && inCategory.length === 0) {
        notes.push({ code: 'no-matching-category', message: 'No place has any of the requested categories.' });
    } else if (candidates.length === 0) {
        notes.push({
            code: 'all-filtered-out',
            message: `No place has at least ${params.minReviews} reviews.`,
            values: { minReviews: params.minReviews },
        });
    } else if (leads.length === 0) {
        notes.push({ code: 'no-leads', message: 'No place has any of the selected gaps: no leads found.' });
    }

    return {
        tables: { all: leads },
        selection: aggregate.selection(leads, params.topK),
        aggregates: { byGap: aggregate.byGap(leads, evaluable), byCategory: aggregate.byCategory(leads) },
        metrics: aggregate.metrics(places, leads, {
            byCategory: places.length - inCategory.length,
            byMinReviews: inCategory.length - candidates.length,
        }),
        notes,
    };
}

const METRIC_FORMATS: Record<(typeof LEADS_METRICS)[number], NumberFormat> = {
    placesAnalyzed: 'count',
    leadCount: 'count',
    noWebsite: 'count',
    unclaimed: 'count',
    noPhone: 'count',
    noHours: 'count',
    lowRating: 'count',
    withoutWebsiteShare: 'percent',
    noContact: 'count',
    possibleChains: 'count',
    excludedByCategory: 'count',
    excludedByMinReviews: 'count',
    topScore: 'score',
};

const METRIC_DESCRIPTIONS: Record<(typeof LEADS_METRICS)[number], string> = {
    placesAnalyzed: 'Places analyzed',
    leadCount: 'Leads found',
    noWebsite: 'Leads without a website',
    unclaimed: 'Leads with an unclaimed listing',
    noPhone: 'Leads without a phone',
    noHours: 'Leads without opening hours',
    lowRating: 'Leads with a low rating and many reviews',
    withoutWebsiteShare: 'Share 0-1 of all places without a website',
    noContact: 'Leads with neither phone nor website',
    possibleChains: 'Leads marked as possible chains',
    excludedByCategory: 'Places excluded by the category filter',
    excludedByMinReviews: 'Places excluded by minReviews',
    topScore: 'Highest lead score',
};

export const leadsModule = defineModule<LeadsParams>({
    id: 'leads',
    title: 'Lead priorities',
    description:
        'Ranks places with a weak online presence (no website, unclaimed listing, no phone, no hours, low rating) ' +
        'by demand (reviews) and gaps, score 0-100, with reasons and contact channel.',
    questions: [
        'Who should I contact first?',
        'Which businesses have no website?',
        'Which listings are unclaimed?',
        'Best prospects in a category?',
    ],
    requires: ['reviewsCount', 'website', 'unclaimed', 'phone', 'hours', 'rating'],
    paramsSchema: LeadsParamsSchema,
    tables: [
        {
            name: 'all',
            description: 'All leads in priority order',
            columns: [
                { name: 'rank', description: 'Position, 1 = first', format: 'count' },
                { name: 'name', description: 'Business name' },
                { name: 'category', description: 'Primary category' },
                { name: 'score', description: 'Priority 0-100', format: 'score' },
                { name: 'gaps', description: 'Gaps with labels' },
                { name: 'contact', description: 'phone, website or none' },
                { name: 'reviewsCount', description: 'Reviews', format: 'count' },
                { name: 'rating', description: 'Rating 1-5', format: 'rating' },
                { name: 'phone', description: 'Phone or null' },
                { name: 'website', description: 'Website or null' },
                { name: 'possibleChain', description: 'Same name repeated in the dataset' },
                { name: 'lat', description: 'Latitude', format: 'coordinate' },
                { name: 'lng', description: 'Longitude', format: 'coordinate' },
                { name: 'id', description: 'Google place id' },
            ],
            summaryColumns: ['rank', 'name', 'category', 'score', 'gaps', 'contact', 'rating', 'reviewsCount'],
            placeKey: 'id',
            placeColumns: ['rank', 'score', 'gaps', 'possibleChain'],
        },
    ],
    aggregates: ['byGap', 'byCategory'],
    metrics: LEADS_METRICS.map((name) => ({
        name,
        description: METRIC_DESCRIPTIONS[name],
        format: METRIC_FORMATS[name],
    })),
    headline: [
        { metric: 'leadCount', label: 'Leads found' },
        { metric: 'noWebsite', label: 'Without a website' },
        { metric: 'unclaimed', label: 'Unclaimed listings' },
        { metric: 'noContact', label: 'No known contact' },
    ],
    resultSchema: LeadsResultSchema,
    run: runLeads,
});
