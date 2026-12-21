/**
 * The settings each analysis ran with, written in the report language and shown under the header
 * (009 real runs: a filter left out by the composer must be visible to the reader). Built by code from
 * the executed params; values differing from the module defaults only, never `topK` (a composer setting).
 */
import type { ModuleId } from '../data/types.js';
import type { ExecutedRun } from '../compose/types.js';
import { FALLBACK_TEXTS } from '../compose/layout/fallback-texts.js';
import type { Catalog } from '../modules/catalog.js';
import { formatHour, formatNumber, formatWeekday } from './format.js';
import { fixedLabel } from './labels.js';
import type { PageFilters, ReportLocale, TextsLanguage } from './types.js';

type Words = Record<string, string>;

const SETTINGS: Record<TextsLanguage, Words> = {
    en: {
        categories: 'Categories',
        excludeCategories: 'Excluded categories',
        gaps: 'Gaps',
        minReviews: 'Minimum reviews',
        cellSizeMeters: 'Zone side',
        days: 'Days',
        fromHour: 'From',
        toHour: 'Until',
        rating: 'Rating',
        reviews: 'Reviews',
        has: 'With',
        lacks: 'Without',
        postalCodes: 'Postal codes',
        neighborhoods: 'Neighborhoods',
        nameContains: 'Name contains',
        groupBy: 'Grouped by',
        sortBy: 'Sorted by',
        order: 'Order',
        minGroupSize: 'Groups of at least',
    },
    it: {
        categories: 'Categorie',
        excludeCategories: 'Categorie escluse',
        gaps: 'Carenze',
        minReviews: 'Recensioni minime',
        cellSizeMeters: 'Lato delle zone',
        days: 'Giorni',
        fromHour: 'Dalle',
        toHour: 'Fino alle',
        rating: 'Voto',
        reviews: 'Recensioni',
        has: 'Con',
        lacks: 'Senza',
        postalCodes: 'CAP',
        neighborhoods: 'Quartieri',
        nameContains: 'Nome contiene',
        groupBy: 'Raggruppate per',
        sortBy: 'Ordinate per',
        order: 'Ordine',
        minGroupSize: 'Gruppi di almeno',
    },
};

const VALUES: Record<TextsLanguage, Record<string, Words>> = {
    en: {
        groupBy: {
            category: 'category',
            postalCode: 'postal code',
            neighborhood: 'neighborhood',
            ratingBand: 'rating band',
            reviewsBand: 'reviews band',
            website: 'website',
            phone: 'phone',
            claimed: 'claimed listing',
            none: 'none (list of places)',
        },
        sortBy: {
            count: 'number of places',
            avgRating: 'average rating',
            totalReviews: 'total reviews',
            medianReviews: 'median reviews',
            websiteShare: 'share with a website',
            claimedShare: 'share claimed',
            name: 'name',
            rating: 'rating',
            reviews: 'reviews',
        },
        order: { desc: 'descending', asc: 'ascending' },
        range: { atLeast: 'at least {value}', below: 'below {value}' },
    },
    it: {
        groupBy: {
            category: 'categoria',
            postalCode: 'CAP',
            neighborhood: 'quartiere',
            ratingBand: 'fascia di voto',
            reviewsBand: 'fascia di recensioni',
            website: 'sito web',
            phone: 'telefono',
            claimed: 'scheda rivendicata',
            none: 'nessuno (elenco di attività)',
        },
        sortBy: {
            count: 'numero di attività',
            avgRating: 'voto medio',
            totalReviews: 'recensioni totali',
            medianReviews: 'recensioni mediane',
            websiteShare: 'quota con sito web',
            claimedShare: 'quota rivendicate',
            name: 'nome',
            rating: 'voto',
            reviews: 'recensioni',
        },
        order: { desc: 'decrescente', asc: 'crescente' },
        range: { atLeast: 'almeno {value}', below: 'sotto {value}' },
    },
};

const HIDDEN = new Set(['topK']);
/** Shown even when equal to the default: it says what the table is. */
const ALWAYS = new Set(['groupBy']);

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const isEmpty = (v: unknown) => v === undefined || v === null || (Array.isArray(v) && v.length === 0);

/** Title of a module in the report language (the English title of its declaration when none is translated). */
export function moduleTitle(module: ModuleId, lang: TextsLanguage, catalog: Catalog): string {
    return FALLBACK_TEXTS[lang].modules?.[module]?.title ?? catalog.declaration(module).title;
}

/** Settings of every executed run, in the report language. */
export function pageFilters(runs: readonly ExecutedRun[], catalog: Catalog, locale: ReportLocale): PageFilters[] {
    const lang = locale.texts;
    const num = (v: unknown) => formatNumber(v, 'decimal', locale.numberLocale);
    const list = (v: unknown, each: (x: unknown) => string) => (Array.isArray(v) ? v.map(each).join(', ') : each(v));

    const value = (name: string, v: unknown): string => {
        const words = VALUES[lang];
        switch (name) {
            case 'gaps':
                return list(v, (x) => fixedLabel(lang, x) ?? String(x));
            case 'has':
            case 'lacks':
                return list(v, (x) => fixedLabel(lang, `field.${String(x)}`) ?? String(x));
            case 'days':
                return list(v, (x) => formatWeekday(Number(x), locale.numberLocale));
            case 'fromHour':
            case 'toHour':
                return formatHour(Number(v), locale.numberLocale);
            case 'cellSizeMeters':
                return `${num(v)} m`;
            case 'groupBy':
            case 'sortBy':
            case 'order':
                return words[name]?.[String(v)] ?? String(v);
            case 'rating':
            case 'reviews': {
                const range = v as { atLeast?: number; below?: number };
                return (['atLeast', 'below'] as const)
                    .filter((k) => range[k] !== undefined)
                    .map((k) => (words.range?.[k] ?? k).replace('{value}', num(range[k])))
                    .join(', ');
            }
            default:
                return list(v, (x) => (typeof x === 'number' ? num(x) : String(x)));
        }
    };

    return runs.map((run) => {
        const declaration = catalog.declaration(run.module);
        const parsed = declaration.paramsSchema.safeParse({});
        const defaults = (parsed.success ? parsed.data : {}) as Record<string, unknown>;
        const items = Object.entries(run.params)
            .filter(([name, v]) => !HIDDEN.has(name) && !isEmpty(v) && (ALWAYS.has(name) || !same(v, defaults[name])))
            .map(([name, v]) => ({ label: SETTINGS[lang][name] ?? name, value: value(name, v) }))
            .filter((item) => item.value !== '');
        return { title: moduleTitle(run.module, lang, catalog), items };
    });
}
