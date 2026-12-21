import type { Place } from '../../data/types.js';
import { categorySet, matchesCategories } from '../shared.js';
import {
    COMPLETE_COLLECTION,
    defineModule,
    type AggregateRow,
    type ModuleContext,
    type ModuleResult,
    type Note,
    type NumberFormat,
} from '../types.js';
import { DENSITY } from './config.js';
import { findGaps } from './gaps.js';
import {
    assignCells,
    cellBounds,
    cellRef,
    chooseCellSize,
    extentOf,
    median,
    parseKey,
    projection,
    type Cell,
    type Extent,
    type Projection,
} from './grid.js';
import { findIsolated } from './isolated.js';
import { disambiguateLabels, zoneLabel } from './labels.js';
import { DensityParamsSchema, type DensityParams } from './params.js';
import {
    DENSITY_METRICS,
    DensityResultSchema,
    type DensityMetric,
    type DensityNoteCode,
    type PlaceZone,
    type PossibleGap,
    type RankedZone,
    type Zone,
    type ZoneSelectionRow,
} from './schema.js';
import { compareZones, isJudgeable, scoreZone, zoneFigures, type AreaContext, type ZoneFigures } from './score.js';

const note = (code: DensityNoteCode, message: string, values?: Note['values']): Note =>
    values ? { code, message, values } : { code, message };
const round = (x: number, digits: number) => Math.round(x * 10 ** digits) / 10 ** digits;

interface BuiltZone {
    cell: Cell;
    members: Place[];
    figures: ZoneFigures;
    zone: Zone;
}

function centerAndBounds(cell: Cell, proj: Projection, size: number) {
    const b = cellBounds(cell, proj, size);
    return { lat: round((b.south + b.north) / 2, 7), lng: round((b.west + b.east) / 2, 7), ...b };
}

function buildZone(
    cell: Cell,
    members: Place[],
    extent: Extent,
    proj: Projection,
    size: number,
    isOffer: (p: Place) => boolean,
): BuiltZone {
    const ref = cellRef(cell, extent);
    const figures = zoneFigures(members, isOffer);
    const km2 = (size / 1000) ** 2;
    return {
        cell,
        members,
        figures,
        zone: {
            ref,
            label: zoneLabel(members, ref),
            places: members.length,
            offer: figures.offer,
            context: figures.context,
            offerDensity: round(figures.offer / km2, 2),
            reviews: figures.reviews,
            reviewsPerPlace: figures.reviewsPerPlace,
            avgRating: figures.avgRating,
            judgeable: isJudgeable(figures),
            score: null,
            underserved: false,
            ...centerAndBounds(cell, proj, size),
        },
    };
}

/**
 * Splits the area into square zones and ranks the zones that look underserved compared with the rest of the
 * area (spec 007). Pure and deterministic: no network, no LLM, no charging.
 */
export function runDensity(places: readonly Place[], params: DensityParams, ctx: ModuleContext): ModuleResult {
    const notes: Note[] = [];
    const collection = ctx.collection ?? COMPLETE_COLLECTION;
    const wanted = categorySet(params.categories);
    const isOffer = (p: Place) => matchesCategories(p, wanted);

    const isolated = findIsolated(places.map((p) => p.location));
    const included = places.filter((_, i) => !isolated.has(i));
    const offerTotal = included.filter(isOffer).length;
    const noMatch = wanted.size > 0 && offerTotal === 0;
    const contextShare = included.length > 0 ? (included.length - offerTotal) / included.length : 0;
    const contextMode = wanted.size > 0 && !noMatch && contextShare >= DENSITY.MIN_CONTEXT_SHARE;

    const proj = projection(included.map((p) => p.location));
    const choice = chooseCellSize(
        included.map((p) => p.location),
        proj,
        params.cellSizeMeters,
    );
    const size = choice.size;
    const cells = assignCells(
        included.map((p) => p.location),
        proj,
        size,
    );
    const extent = extentOf([...cells.keys()].map(parseKey));
    const built = [...cells]
        .map(([key, idx]) =>
            buildZone(
                parseKey(key),
                idx.map((i) => included[i]!),
                extent,
                proj,
                size,
                isOffer,
            ),
        )
        .sort((a, b) => b.cell.cy - a.cell.cy || a.cell.cx - b.cell.cx);
    disambiguateLabels(built.map((b) => b.zone));

    // Ranking (research R4).
    const judgeable = built.filter((b) => b.zone.judgeable);
    const tooFew = included.length < DENSITY.MIN_PLACES || judgeable.length < DENSITY.MIN_JUDGEABLE_ZONES;
    const area: AreaContext = {
        contextMode,
        areaShare: included.length > 0 ? offerTotal / included.length : 0,
        areaMedian: median(
            judgeable
                .filter((b) => b.figures.offer >= DENSITY.MIN_DEMAND_OFFER && b.figures.reviewsPerPlace !== null)
                .map((b) => b.figures.reviewsPerPlace!),
        ),
    };
    let ranking: RankedZone[] = [];
    if (!noMatch && !tooFew) {
        const scored = judgeable.map((b) => {
            const s = scoreZone(b.figures, area);
            b.zone.score = s.score;
            b.zone.underserved = s.score >= DENSITY.UNDERSERVED_MIN;
            return { b, ...s, reviews: b.figures.reviews, places: b.zone.places, row: -b.cell.cy, col: b.cell.cx };
        });
        ranking = scored
            .sort(compareZones)
            .map((s, i) => ({ ...s.b.zone, rank: i + 1, score: s.score, reasons: s.reasons }));
    }

    // Possible gaps (research R5).
    const gapCells = findGaps(new Set(cells.keys()), extent);
    const gaps: PossibleGap[] = gapCells.map((g) => ({
        ref: cellRef(g, extent),
        populatedNeighbors: g.populatedNeighbors,
        ...centerAndBounds(g, proj, size),
    }));

    // Zone of every place, for places.json.
    const zoneOfPlace = new Map<string, string>();
    for (const b of built) for (const p of b.members) zoneOfPlace.set(p.id, b.zone.ref);
    const placeZones: PlaceZone[] = places.map((p) => ({ id: p.id, zone: zoneOfPlace.get(p.id) ?? null }));

    const byZone: AggregateRow[] = built
        .filter((b) => b.figures.offer > 0)
        .sort((a, b) => b.figures.offer - a.figures.offer)
        .slice(0, DENSITY.BY_ZONE_ROWS)
        .map((b) => ({ key: b.zone.ref, label: { untrusted: b.zone.label }, count: b.figures.offer }));

    const selection: ZoneSelectionRow[] = ranking.slice(0, params.topK).map((z) => ({
        rank: z.rank,
        ref: z.ref,
        label: { untrusted: z.label },
        score: z.score,
        reasons: z.reasons.map((r) => r.code),
        offer: z.offer,
        context: z.context,
        reviewsPerPlace: z.reviewsPerPlace,
    }));

    // Notes (FR-015, FR-016), in a fixed order.
    if (noMatch) {
        notes.push(
            note(
                'no-matching-category',
                'No place has any of the requested categories: no ranking of underserved zones.',
            ),
        );
    } else if (tooFew) {
        notes.push(
            note(
                'too-few-zones',
                `Too few places or zones to compare (${included.length} places, ${judgeable.length} zones with at least ${DENSITY.MIN_ZONE_PLACES} places): no ranking of underserved zones.`,
                { places: included.length, zones: judgeable.length, minPlaces: DENSITY.MIN_ZONE_PLACES },
            ),
        );
    }
    if (ranking.length > 0) {
        notes.push(
            note(
                'relative-measure',
                'Zones are compared only with the rest of the collected area: there is no population data, so "underserved" is relative to the places found.',
            ),
        );
        if (!contextMode) {
            notes.push(
                note(
                    'no-context',
                    'No comparison with other categories was possible: every place counts as offer and only reviews per place are compared.',
                ),
            );
        }
    }
    if (isolated.size > 0) {
        notes.push(
            note('isolated-excluded', `${isolated.size} places far from all the others were left out of the zones.`, {
                count: isolated.size,
            }),
        );
    }
    if (collection.truncatedByLimit > 0 || collection.searchLimitReached) {
        notes.push(
            note(
                'possibly-incomplete',
                'The collection may not cover the whole area (the place limit was reached): zones at the edges are less reliable.',
            ),
        );
    }
    if (gaps.length > 0) {
        notes.push(
            note(
                'possible-gaps',
                `${gaps.length} empty zones are surrounded by zones with places: they may be parks, water or areas without residents, so check them before drawing conclusions.`,
                { count: gaps.length },
            ),
        );
    }
    if (choice.raised) {
        notes.push(
            note(
                'cell-size-raised',
                `The zone size was raised to ${size} m to stay within ${DENSITY.MAX_GRID_CELLS} zones.`,
                { size, maxZones: DENSITY.MAX_GRID_CELLS },
            ),
        );
    }

    const metrics: Record<DensityMetric, number> = {
        placesAnalyzed: places.length,
        isolatedExcluded: isolated.size,
        offerPlaces: offerTotal,
        contextPlaces: included.length - offerTotal,
        cellSizeMeters: size,
        zonesWithPlaces: built.length,
        judgeableZones: judgeable.length,
        underservedZones: ranking.filter((z) => z.underserved).length,
        possibleGaps: gaps.length,
        areaReviewsPerPlace: round(area.areaMedian, 1),
        areaShare: round(area.areaShare, 3),
        topScore: ranking[0]?.score ?? 0,
    };

    return {
        tables: { zones: built.map((b) => b.zone), ranking, gaps, placeZones },
        selection,
        aggregates: { byZone },
        metrics,
        notes,
    };
}

const METRIC_INFO: Record<DensityMetric, { description: string; format: NumberFormat }> = {
    placesAnalyzed: { description: 'Places analyzed', format: 'count' },
    isolatedExcluded: { description: 'Places far from all the others, left out of the zones', format: 'count' },
    offerPlaces: {
        description: 'Places of the searched categories (all places when none is searched)',
        format: 'count',
    },
    contextPlaces: { description: 'Other places', format: 'count' },
    cellSizeMeters: { description: 'Side of the square zones in meters', format: 'count' },
    zonesWithPlaces: { description: 'Zones with at least one place', format: 'count' },
    judgeableZones: { description: 'Zones with enough places to be compared', format: 'count' },
    underservedZones: { description: 'Zones that look underserved (score from 60)', format: 'count' },
    possibleGaps: { description: 'Empty zones surrounded by zones with places', format: 'count' },
    areaReviewsPerPlace: { description: 'Median reviews per place of the compared zones', format: 'decimal' },
    areaShare: { description: 'Share 0-1 of the searched categories among all places', format: 'percent' },
    topScore: { description: 'Highest zone score', format: 'score' },
};

const coordinates = (['lat', 'lng', 'south', 'west', 'north', 'east'] as const).map((name) => ({
    name,
    description: {
        lat: 'Center latitude',
        lng: 'Center longitude',
        south: 'South edge',
        west: 'West edge',
        north: 'North edge',
        east: 'East edge',
    }[name],
    format: 'coordinate' as const,
}));

const zoneColumns = [
    { name: 'label', description: 'Zone name from postal code and neighborhood' },
    { name: 'places', description: 'Places in the zone', format: 'count' as const },
    { name: 'offer', description: 'Places of the searched categories', format: 'count' as const },
    { name: 'context', description: 'Other places', format: 'count' as const },
    { name: 'offerDensity', description: 'Searched places per square km', format: 'decimal' as const },
    { name: 'reviewsPerPlace', description: 'Reviews per searched place', format: 'decimal' as const },
    { name: 'avgRating', description: 'Average rating of the searched places', format: 'rating' as const },
    { name: 'reviews', description: 'Reviews of the searched places', format: 'count' as const },
    { name: 'judgeable', description: 'Enough places to be compared' },
    { name: 'underserved', description: 'Score from 60' },
];

export const densityModule = defineModule<DensityParams>({
    id: 'density',
    title: 'Underserved zones',
    description:
        'Splits the area into equal square zones, counts places per zone and ranks the zones that look underserved ' +
        'compared with the rest of the area: many reviews per place, or many other businesses and few of the ' +
        'searched categories. Relative measure, no population data.',
    questions: [
        'Where should I open a new shop?',
        'Which areas have few pharmacies?',
        'Where are restaurants concentrated?',
        'Which neighborhood has the fewest gyms?',
    ],
    requires: ['location'],
    paramsSchema: DensityParamsSchema,
    tables: [
        {
            name: 'ranking',
            description: 'Compared zones, most underserved first, with reasons',
            columns: [
                { name: 'rank', description: 'Position, 1 = most underserved', format: 'count' },
                { name: 'score', description: 'Underserved score 0-100', format: 'score' },
                { name: 'reasons', description: 'Reasons with labels' },
                ...zoneColumns,
                { name: 'ref', description: 'Grid reference, e.g. B3' },
                ...coordinates,
            ],
            summaryColumns: ['rank', 'ref', 'label', 'score', 'reasons', 'offer', 'context', 'reviewsPerPlace'],
            zoneValue: 'score',
        },
        {
            name: 'zones',
            description: 'Every zone with places, north to south',
            columns: [
                ...zoneColumns,
                { name: 'score', description: 'Underserved score 0-100, null if not compared', format: 'score' },
                { name: 'ref', description: 'Grid reference, e.g. B3' },
                ...coordinates,
            ],
            zoneValue: 'offer',
        },
        {
            name: 'gaps',
            description: 'Empty zones surrounded by zones with places: maybe parks or water, check them',
            columns: [
                { name: 'ref', description: 'Grid reference' },
                { name: 'populatedNeighbors', description: 'Neighbor zones with places (3 or 4)', format: 'count' },
                ...coordinates,
            ],
        },
        {
            name: 'placeZones',
            description: 'Zone of every place',
            columns: [
                { name: 'id', description: 'Google place id' },
                { name: 'zone', description: 'Grid reference of the zone, null for isolated places' },
            ],
            placeKey: 'id',
            placeColumns: ['zone'],
            internal: true,
        },
    ],
    aggregates: ['byZone'],
    metrics: DENSITY_METRICS.map((name) => ({ name, ...METRIC_INFO[name] })),
    headline: [
        { metric: 'underservedZones', label: 'Underserved zones' },
        { metric: 'judgeableZones', label: 'Zones compared' },
        { metric: 'possibleGaps', label: 'Possible gaps' },
        { metric: 'cellSizeMeters', label: 'Zone size, meters' },
    ],
    resultSchema: DensityResultSchema,
    run: runDensity,
});
