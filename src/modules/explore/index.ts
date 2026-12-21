import type { Place } from '../../data/types.js';
import {
    COMPLETE_COLLECTION,
    defineModule,
    type ModuleContext,
    type ModuleResult,
    type Note,
    type NumberFormat,
} from '../types.js';
import { EXPLORE } from './config.js';
import { filterPlaces, type FilterField } from './filter.js';
import { groupPlaces, median } from './group.js';
import {
    effectiveSort,
    ExploreParamsSchema,
    type ExploreParams,
    type GroupSort,
    type ListSort,
    type PresenceField,
} from './params.js';
import {
    EXPLORE_METRICS,
    ExploreResultSchema,
    type ExploreMetric,
    FIELD_LABELS,
    type ExploreNoteCode,
    type FieldCode,
    type GroupRow,
    type MatchRow,
    type PlaceRow,
} from './schema.js';
import { comparePlaces } from './sort.js';
import { presence } from './filter.js';

const note = (code: ExploreNoteCode, message: string, values?: Note['values']): Note =>
    values ? { code, message, values } : { code, message };
const round2 = (x: number) => Math.round(x * 100) / 100;
const round3 = (x: number) => Math.round(x * 1000) / 1000;

/** Field names in notes: English word in the message, `field.*` code in `values` for the page translation. */
const fieldWord = (field: FilterField | PresenceField) => FIELD_LABELS[`field.${field}`];
const FIELD_ORDER: readonly FilterField[] = ['rating', 'reviewsCount', 'claimed', 'postalCode', 'neighborhood'];
const GROUP_FIELD_CODES: Record<Exclude<ExploreParams['groupBy'], 'none'>, FieldCode> = {
    category: 'field.category',
    postalCode: 'field.postalCode',
    neighborhood: 'field.neighborhood',
    ratingBand: 'field.rating',
    reviewsBand: 'field.reviewsCount',
    website: 'field.website',
    phone: 'field.phone',
    claimed: 'field.claimed',
};

const filledText = (s: string | null) => (s !== null && s.trim() !== '' ? s.trim() : null);

function placeRow(p: Place, rank: number): PlaceRow {
    return {
        rank,
        placeId: p.id,
        name: p.name,
        category: p.category,
        rating: p.rating,
        reviewsCount: p.reviewsCount,
        website: presence(p, 'website') === true,
        phone: presence(p, 'phone') === true,
        claimed: presence(p, 'claimed'),
        postalCode: filledText(p.postalCode),
        neighborhood: filledText(p.neighborhood),
        lat: p.location.lat,
        lng: p.location.lng,
        mapsUrl: p.mapsUrl,
    };
}

/**
 * Filters the places, groups them by one field or lists them, and sorts (spec 009). Pure and deterministic:
 * no network, no LLM, no charging.
 */
export function runExplore(places: readonly Place[], params: ExploreParams, ctx: ModuleContext): ModuleResult {
    const { profile } = ctx;
    const collection = ctx.collection ?? COMPLETE_COLLECTION;
    const filtered = filterPlaces(places, params, profile);
    const matched = filtered.matched;
    const sort = effectiveSort(params);
    const notes: Note[] = [];

    let groups: GroupRow[] = [];
    let placeRows: PlaceRow[] = [];
    let grouping: ReturnType<typeof groupPlaces> | undefined;
    if (params.groupBy === 'none') {
        const sorted = [...matched].sort(comparePlaces(sort as ListSort, params.order));
        placeRows = sorted.map((p, i) => placeRow(p, i + 1));
    } else {
        grouping = groupPlaces(matched, params.groupBy, sort as GroupSort, params.order, params.minGroupSize, profile);
        groups = grouping.rows;
    }

    const rankOf = new Map(placeRows.map((r) => [r.placeId, r.rank]));
    const matchedIds = new Set(matched.map((p) => p.id));
    const matches: MatchRow[] = places.map((p) => ({
        placeId: p.id,
        matched: matchedIds.has(p.id),
        rank: rankOf.get(p.id) ?? null,
    }));

    // Notes (spec FR-012, FR-013), in a fixed order.
    if (matched.length === 0) notes.push(note('no-match', 'No place matches the filters.'));
    for (const field of FIELD_ORDER) {
        const count = filtered.missing[field] ?? 0;
        if (count === 0) continue;
        notes.push(
            note('missing-values', `${count} places were left out because they have no ${fieldWord(field)}.`, {
                count,
                field: `field.${field}`,
            }),
        );
    }
    for (const field of filtered.notCollected) {
        notes.push(
            note(
                'field-not-collected',
                `The ${fieldWord(field)} was collected for no place: that filter was not applied.`,
                { field: `field.${field}` },
            ),
        );
    }
    if (
        grouping &&
        params.groupBy !== 'none' &&
        matched.length > 0 &&
        grouping.notGiven / matched.length > EXPLORE.SPARSE_GROUP_SHARE
    ) {
        const fieldCode = GROUP_FIELD_CODES[params.groupBy];
        const coverage = Math.round((1 - grouping.notGiven / matched.length) * 100);
        notes.push(
            note(
                'group-field-sparse',
                `${grouping.notGiven} places have no ${FIELD_LABELS[fieldCode]} and are grouped as "Not given" (the field is known for ${coverage}% of them).`,
                { count: grouping.notGiven, coverage, field: fieldCode },
            ),
        );
    }
    if (grouping && grouping.smallExcluded.groups > 0) {
        const { groups: g, places: n } = grouping.smallExcluded;
        notes.push(
            note(
                'small-groups-excluded',
                `${g} groups with fewer than ${params.minGroupSize} places (${n} places in all) were left out.`,
                { groups: g, places: n, minGroupSize: params.minGroupSize },
            ),
        );
    }
    if (grouping && grouping.merged > 0) {
        notes.push(
            note(
                'groups-merged',
                `${grouping.merged} smaller groups beyond the first ${EXPLORE.MAX_GROUPS} are merged into "Others".`,
                { groups: grouping.merged, maxGroups: EXPLORE.MAX_GROUPS },
            ),
        );
    }
    const few = groups.filter((g) => g.rank !== null && g.fewPlaces).length;
    if (few > 0) {
        notes.push(
            note(
                'few-places',
                `${few} groups have fewer than ${EXPLORE.FEW_PLACES} places: their averages are not reliable.`,
                { groups: few, fewPlaces: EXPLORE.FEW_PLACES },
            ),
        );
    }
    if (collection.truncatedByLimit > 0 || collection.searchLimitReached) {
        notes.push(
            note(
                'collection-incomplete',
                'The collection may be incomplete (the place limit was reached): counts and shares cover only the places collected.',
            ),
        );
    }

    const ratings = matched.map((p) => p.rating).filter((r): r is number => r !== null);
    const reviews = matched.map((p) => p.reviewsCount).filter((r): r is number => r !== null);
    const metrics: Record<ExploreMetric, number> = {
        placesAnalyzed: places.length,
        matchedPlaces: matched.length,
        matchedShare: places.length > 0 ? round3(matched.length / places.length) : 0,
        avgRating: ratings.length > 0 ? round2(ratings.reduce((a, b) => a + b, 0) / ratings.length) : 0,
        medianReviews: round2(median(reviews) ?? 0),
        groupCount: groups.filter((g) => g.rank !== null).length,
        missingExcluded: filtered.missingExcluded,
    };

    const label = (g: GroupRow) => (g.code !== null ? g.label : { untrusted: g.label });
    const selection =
        params.groupBy === 'none'
            ? placeRows.slice(0, params.topK).map((r) => ({
                  rank: r.rank,
                  name: { untrusted: r.name },
                  category: { untrusted: r.category },
                  rating: r.rating,
                  reviewsCount: r.reviewsCount,
              }))
            : groups.slice(0, params.topK).map((g) => ({
                  rank: g.rank,
                  label: label(g),
                  count: g.count,
                  share: g.share,
                  avgRating: g.avgRating,
                  totalReviews: g.totalReviews,
              }));

    return {
        tables: { groups, places: placeRows, matches },
        selection,
        aggregates: {
            byGroup: groups.map((g) => ({ key: g.key, code: g.code, label: label(g), count: g.count })),
        },
        metrics,
        notes,
    };
}

const METRIC_INFO: Record<ExploreMetric, { description: string; format: NumberFormat }> = {
    placesAnalyzed: { description: 'Places analyzed', format: 'count' },
    matchedPlaces: { description: 'Matched places', format: 'count' },
    matchedShare: { description: 'Share matched', format: 'percent' },
    avgRating: { description: 'Average rating, matched', format: 'rating' },
    medianReviews: { description: 'Median reviews, matched', format: 'decimal' },
    groupCount: { description: 'Groups, none for a list', format: 'count' },
    missingExcluded: { description: 'Left out for a missing value', format: 'count' },
};

export const exploreModule = defineModule<ExploreParams>({
    id: 'explore',
    title: 'Explore: filter, group, sort',
    description:
        'Fallback for simple questions no other module answers: filter places, group by one field or list them, ' +
        'sort. Never instead of leads, density or hours.',
    questions: ['Pharmacies per postal code?', 'Best rated categories?', 'Many reviews, low rating?'],
    requires: [],
    inDefaultReport: false,
    paramsSchema: ExploreParamsSchema,
    tables: [
        {
            name: 'groups',
            description: 'Groups in the chosen order; "Not given" and "Others" last',
            columns: [
                { name: 'label', description: 'Group' },
                { name: 'count', description: 'Places', format: 'count' },
                { name: 'share', description: 'Share of matched places', format: 'percent' },
                { name: 'avgRating', description: 'Average rating', format: 'rating' },
                { name: 'totalReviews', description: 'Total reviews', format: 'count' },
                { name: 'medianReviews', description: 'Median reviews', format: 'decimal' },
                { name: 'websiteShare', description: 'Share with a website', format: 'percent' },
                { name: 'claimedShare', description: 'Share with a claimed listing', format: 'percent' },
                { name: 'rank', description: 'Position, empty for Not given and Others', format: 'count' },
                { name: 'fewPlaces', description: 'Fewer than three places' },
            ],
            summaryColumns: ['rank', 'label', 'count', 'avgRating'],
            emptyByDesign: true,
        },
        {
            name: 'places',
            description: 'Matched places in the chosen order (list only)',
            columns: [
                { name: 'name', description: 'Business name' },
                { name: 'category', description: 'Primary category' },
                { name: 'rating', description: 'Rating 1-5', format: 'rating' },
                { name: 'reviewsCount', description: 'Reviews', format: 'count' },
                { name: 'website', description: 'Has a website' },
                { name: 'phone', description: 'Has a phone number' },
                { name: 'claimed', description: 'Claimed listing' },
                { name: 'postalCode', description: 'Postal code' },
                { name: 'neighborhood', description: 'Neighborhood' },
                { name: 'rank', description: 'Position', format: 'count' },
                { name: 'lat', description: 'Latitude', format: 'coordinate' },
                { name: 'lng', description: 'Longitude', format: 'coordinate' },
                { name: 'mapsUrl', description: 'Google Maps link' },
            ],
            summaryColumns: ['rank', 'name', 'category', 'rating', 'reviewsCount'],
            emptyByDesign: true,
        },
        {
            name: 'matches',
            description: 'Whether each place passed the filters',
            columns: [
                { name: 'placeId', description: 'Google place id' },
                { name: 'matched', description: 'Passed the filters' },
                { name: 'rank', description: 'Position in the list', format: 'count' },
            ],
            placeKey: 'placeId',
            placeColumns: ['matched', 'rank'],
            internal: true,
        },
    ],
    aggregates: ['byGroup'],
    metrics: EXPLORE_METRICS.map((name) => ({ name, ...METRIC_INFO[name] })),
    headline: [
        { metric: 'matchedPlaces', label: 'Matching places' },
        { metric: 'matchedShare', label: 'Share of all places' },
        { metric: 'avgRating', label: 'Average rating' },
        { metric: 'groupCount', label: 'Groups' },
    ],
    resultSchema: ExploreResultSchema,
    run: runExplore,
});
