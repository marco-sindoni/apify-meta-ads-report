import type { Place } from '../../data/types.js';
import { categorySet, matchesCategories } from '../shared.js';
import { defineModule, type AggregateRow, type ModuleResult, type Note, type NumberFormat } from '../types.js';
import { rankBands } from './bands.js';
import { HOURS } from './config.js';
import { HoursParamsSchema, type HoursParams } from './params.js';
import { coverers, placeHours } from './places.js';
import {
    HOURS_METRICS,
    HoursResultSchema,
    type BandSelectionRow,
    type HoursMetric,
    type HoursNoteCode,
    type PlaceHours,
    type WeekSlot,
} from './schema.js';
import { scoreWeek } from './score.js';
import { countWeek, DAYS, knownDay } from './week.js';

const note = (code: HoursNoteCode, message: string, values?: Note['values']): Note =>
    values ? { code, message, values } : { code, message };
const round3 = (x: number) => Math.round(x * 1000) / 1000;
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/**
 * Counts open places in each hour of the week and ranks the time bands where the searched places are often
 * closed (spec 008). Pure and deterministic: no network, no LLM, no charging.
 */
export function runHours(places: readonly Place[], params: HoursParams): ModuleResult {
    const notes: Note[] = [];
    const wanted = categorySet(params.categories);
    const isOffer = (p: Place) => matchesCategories(p, wanted);
    const offer = places.filter(isOffer);
    const others = places.filter((p) => !isOffer(p));
    const noMatch = wanted.size > 0 && offer.length === 0;
    const contextMode =
        wanted.size > 0 && !noMatch && places.length > 0 && others.length / places.length >= HOURS.MIN_CONTEXT_SHARE;

    const offerCount = countWeek(offer);
    const slots = scoreWeek(offerCount, {
        context: contextMode ? countWeek(others) : null,
        days: params.days,
        fromHour: params.fromHour,
        toHour: params.toHour,
    });
    const withHours = offer.filter((p) => Array.from({ length: DAYS }, (_, d) => knownDay(p, d)).some(Boolean));
    const tooFew = !noMatch && withHours.length < HOURS.MIN_PLACES;
    const ranked = !noMatch && !tooFew;

    const bands = ranked ? rankBands(slots) : [];
    const week: WeekSlot[] = slots.map((s) => {
        const score = ranked ? s.score : null;
        return {
            day: s.day,
            hour: s.hour,
            offerOpen: s.offerOpen,
            offerBase: s.offerBase,
            offerShare: s.offerShare === null ? null : round3(s.offerShare),
            contextOpen: s.contextOpen,
            contextShare: s.contextShare === null ? null : round3(s.contextShare),
            active: s.active,
            score,
            uncovered: score !== null && score >= HOURS.UNCOVERED_MIN,
        };
    });

    const hoursOf = new Map<string, PlaceHours>(places.map((p) => [p.id, placeHours(p, bands)]));
    const placeRows = places.map((p) => hoursOf.get(p.id)!);
    const offerHours = offer.map((p) => hoursOf.get(p.id)!);
    const hoursMissing = places.filter((p) => !Array.from({ length: DAYS }, (_, d) => knownDay(p, d)).every(Boolean));
    const share = (flag: (h: PlaceHours) => boolean | null) => {
        const known = offerHours.filter((h) => flag(h) !== null);
        return known.length > 0 ? round3(known.filter((h) => flag(h) === true).length / known.length) : 0;
    };

    const byDay: AggregateRow[] = Array.from({ length: DAYS }, (_, d) => ({
        key: String(d),
        label: DAY_NAMES[d]!,
        count: week.filter((s) => s.day === d && s.offerShare !== null && s.offerShare >= HOURS.HALF_OPEN_SHARE).length,
    }));

    const selection: BandSelectionRow[] = bands.slice(0, params.topK).map(({ row }) => ({
        rank: row.rank,
        band: row.band,
        label: row.label,
        score: row.score,
        reasons: row.reasons.map((r) => r.code),
        openShare: row.openShare,
        bestDayShare: row.bestDayShare,
        contextShare: row.contextShare,
    }));

    // Notes (FR-013, FR-014), in a fixed order.
    const filtered = params.days.length > 0 || params.fromHour > 0 || params.toHour < 24;
    if (noMatch) {
        notes.push(
            note('no-matching-category', 'No place has any of the requested categories: no ranking of time bands.'),
        );
    } else if (tooFew) {
        notes.push(
            note(
                'too-few-places',
                `Too few places with readable opening hours to compare (${withHours.length}, at least ${HOURS.MIN_PLACES} needed): no ranking of time bands.`,
                { places: withHours.length, minPlaces: HOURS.MIN_PLACES },
            ),
        );
    } else {
        notes.push(
            note(
                'declared-hours',
                'Opening hours are the regular hours declared on Google Maps: no holidays, no special closures, no visitor numbers.',
            ),
        );
        if (bands.length === 0) {
            notes.push(
                note('no-uncovered', 'No time band looks uncovered: the searched places are open when the others are.'),
            );
        }
        if (!contextMode) {
            notes.push(
                note(
                    'no-context',
                    'No comparison with other categories was possible: each hour is compared only with the same hour on other days.',
                ),
            );
        }
        if (filtered) {
            notes.push(
                note('filtered', 'Only the requested days and hours were ranked; the week grid shows the whole week.'),
            );
        }
    }
    if (hoursMissing.length > 0) {
        notes.push(
            note(
                'hours-missing',
                `${hoursMissing.length} places have no opening hours or some unreadable days: they are left out of those days, not counted as closed.`,
                { count: hoursMissing.length },
            ),
        );
    }

    const top = bands[0]?.row;
    const metrics: Record<HoursMetric, number> = {
        placesAnalyzed: places.length,
        offerPlaces: offer.length,
        placesWithHours: withHours.length,
        hoursMissing: hoursMissing.length,
        activeSlots: week.filter((s) => s.active).length,
        uncoveredBands: bands.length,
        topBand: top?.band ?? 0,
        topScore: top?.score ?? 0,
        sundayShare: share((h) => h.sunday),
        lateShare: share((h) => h.late),
        open24hPlaces: offerHours.filter((h) => h.allDay === true).length,
        windowStart: params.fromHour,
        windowEnd: params.toHour,
    };

    return {
        tables: {
            week,
            bands: bands.map((b) => b.row),
            coverers: coverers(offer, hoursOf),
            placeHours: placeRows,
        },
        selection,
        aggregates: { byDay },
        metrics,
        notes,
    };
}

const METRIC_INFO: Record<HoursMetric, { description: string; format: NumberFormat }> = {
    placesAnalyzed: { description: 'Places analyzed', format: 'count' },
    offerPlaces: { description: 'Places of the searched categories (all when none is searched)', format: 'count' },
    placesWithHours: { description: 'Searched places with readable hours', format: 'count' },
    hoursMissing: { description: 'Places without hours or with unreadable days', format: 'count' },
    activeSlots: { description: 'Hours of the week when businesses are usually open', format: 'count' },
    uncoveredBands: { description: 'Uncovered time bands', format: 'count' },
    topBand: { description: 'Most uncovered time band', format: 'weekband' },
    topScore: { description: 'Score of the most uncovered band', format: 'score' },
    sundayShare: { description: 'Share of searched places open on Sunday', format: 'percent' },
    lateShare: { description: 'Share of searched places open late in the evening on some day', format: 'percent' },
    open24hPlaces: { description: 'Searched places open around the clock on some day', format: 'count' },
    // Placeholders for the analysed hours, so that texts never write clock times (008 real runs).
    windowStart: {
        description: 'Start of the analysed hours, e.g. "from {{hours.metrics.windowStart}}"',
        format: 'hour',
    },
    windowEnd: { description: 'End of the analysed hours', format: 'hour' },
};

export const hoursModule = defineModule<HoursParams>({
    id: 'hours',
    title: 'Uncovered opening hours',
    description:
        'Counts open places in each hour of the week and ranks the time bands where the searched places are often ' +
        'closed: fewer open than on other days at that hour, or other businesses open and few searched ones. ' +
        'Declared regular hours. Bands are numbers (format weekband): show them via placeholders or tables.',
    questions: [
        'When are pharmacies closed?',
        'Which hours lack open restaurants?',
        'Who is open on Sunday?',
        'Should I open late in the evening?',
    ],
    requires: ['hoursParsed'],
    paramsSchema: HoursParamsSchema,
    tables: [
        {
            name: 'bands',
            description: 'Uncovered time bands, most uncovered first, with reasons',
            columns: [
                { name: 'band', description: 'Days and hours of the band', format: 'weekband' },
                { name: 'score', description: 'Uncovered score 0-100', format: 'score' },
                { name: 'reasons', description: 'Reasons with labels' },
                { name: 'openShare', description: 'Share of searched places open', format: 'percent' },
                {
                    name: 'bestDayShare',
                    description: 'Share open at the same hours on the best day',
                    format: 'percent',
                },
                { name: 'contextShare', description: 'Share of other businesses open', format: 'percent' },
                { name: 'openMin', description: 'Fewest searched places open', format: 'count' },
                { name: 'base', description: 'Searched places with readable hours', format: 'count' },
                { name: 'rank', description: 'Position, 1 = most uncovered', format: 'count' },
                { name: 'label', description: 'Band in fixed English, for agents' },
                { name: 'slots', description: 'Hours in the band', format: 'count' },
                { name: 'dayFrom', description: 'First day', format: 'weekday' },
                { name: 'dayTo', description: 'Last day', format: 'weekday' },
                { name: 'fromHour', description: 'Start hour', format: 'hour' },
                { name: 'toHour', description: 'End hour, past 24 = next day', format: 'hour' },
            ],
            summaryColumns: ['rank', 'label', 'score', 'reasons', 'openShare', 'bestDayShare', 'contextShare'],
        },
        {
            name: 'week',
            description: 'Every hour of the week, Monday 0 to Sunday 23',
            columns: [
                { name: 'day', description: 'Day, 0 = Monday', format: 'weekday' },
                { name: 'hour', description: 'Start hour', format: 'hour' },
                { name: 'offerOpen', description: 'Searched places open', format: 'count' },
                { name: 'offerShare', description: 'Share of searched places open', format: 'percent' },
                { name: 'contextShare', description: 'Share of other businesses open', format: 'percent' },
                { name: 'score', description: 'Uncovered score 0-100, null if not ranked', format: 'score' },
                { name: 'uncovered', description: 'Score from 40' },
                { name: 'active', description: 'Businesses usually open at this hour' },
                { name: 'offerBase', description: 'Searched places with readable hours that day', format: 'count' },
                { name: 'contextOpen', description: 'Other businesses open', format: 'count' },
            ],
            weekValue: 'offerShare',
        },
        {
            name: 'coverers',
            description: 'Searched places open in uncovered bands, most bands first',
            columns: [
                { name: 'name', description: 'Business name' },
                { name: 'bandsCovered', description: 'Uncovered bands in which it is open', format: 'count' },
                { name: 'weeklyHours', description: 'Open hours per week', format: 'decimal' },
                { name: 'sunday', description: 'Open on Sunday' },
                { name: 'late', description: 'Open at 22 on some day' },
                { name: 'allDay', description: 'Open 24 hours on some day' },
                { name: 'category', description: 'Primary category' },
                { name: 'rating', description: 'Rating 1-5', format: 'rating' },
                { name: 'reviewsCount', description: 'Reviews', format: 'count' },
                { name: 'lat', description: 'Latitude', format: 'coordinate' },
                { name: 'lng', description: 'Longitude', format: 'coordinate' },
                { name: 'id', description: 'Google place id' },
            ],
        },
        {
            name: 'placeHours',
            description: 'Opening hours figures of every place',
            columns: [
                { name: 'id', description: 'Google place id' },
                { name: 'weeklyHours', description: 'Open hours per week', format: 'decimal' },
                { name: 'hoursComplete', description: 'Every day readable' },
                { name: 'sunday', description: 'Open on Sunday' },
                { name: 'late', description: 'Open at 22 on some day' },
                { name: 'allDay', description: 'Open 24 hours on some day' },
                { name: 'bandsCovered', description: 'Uncovered bands in which it is open', format: 'count' },
            ],
            placeKey: 'id',
            placeColumns: ['weeklyHours', 'hoursComplete', 'sunday', 'late', 'allDay', 'bandsCovered'],
            internal: true,
        },
    ],
    aggregates: ['byDay'],
    metrics: HOURS_METRICS.map((name) => ({ name, ...METRIC_INFO[name] })),
    headline: [
        { metric: 'uncoveredBands', label: 'Uncovered time bands' },
        { metric: 'sundayShare', label: 'Open on Sunday' },
        { metric: 'lateShare', label: 'Open late' },
        { metric: 'open24hPlaces', label: 'Open around the clock' },
    ],
    resultSchema: HoursResultSchema,
    run: runHours,
});
