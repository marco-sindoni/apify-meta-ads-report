/**
 * The settings each analysis ran with, written in the report language and shown under the header, so a filter left
 * out by the composer is visible to the reader. Built by code from the executed params; values differing from the
 * module defaults only, never `topK` (a composer setting).
 */
import type { ModuleId } from '../data/types.js';
import type { ExecutedRun } from '../compose/types.js';
import { FALLBACK_TEXTS } from '../compose/layout/fallback-texts.js';
import type { Catalog } from '../modules/catalog.js';
import { formatDate, formatNumber } from './format.js';
import { codeLabel, type LabelKind } from './labels.js';
import type { PageFilters, ReportLocale, TextsLanguage } from './types.js';

type Words = Record<string, string>;

const SETTINGS: Record<TextsLanguage, Words> = {
    en: {
        advertisers: 'Advertisers',
        minDays: 'Running for at least',
        period: 'Period',
        offer: 'Offer',
        status: 'Status',
        formats: 'Formats',
        platforms: 'Platforms',
        offers: 'Offers',
        angles: 'Message angles',
        startedFrom: 'Started from',
        startedTo: 'Started until',
        textContains: 'Text contains',
        groupBy: 'Grouped by',
        sortBy: 'Sorted by',
        order: 'Order',
    },
    it: {
        advertisers: 'Inserzionisti',
        minDays: 'In corso da almeno',
        period: 'Periodo',
        offer: 'Offerta',
        status: 'Stato',
        formats: 'Formati',
        platforms: 'Piattaforme',
        offers: 'Offerte',
        angles: 'Leve del messaggio',
        startedFrom: 'Avviati dal',
        startedTo: 'Avviati fino al',
        textContains: 'Testo contiene',
        groupBy: 'Raggruppati per',
        sortBy: 'Ordinati per',
        order: 'Ordine',
    },
};

const VALUES: Record<TextsLanguage, Record<string, Words>> = {
    en: {
        period: { month: 'month', week: 'week' },
        status: { any: 'any', running: 'still running', stopped: 'stopped' },
        groupBy: {
            none: 'none (list of ads)',
            advertiser: 'advertiser',
            format: 'format',
            platform: 'platform',
            offer: 'offer',
            angle: 'message angle',
            cta: 'call to action',
            domain: 'landing domain',
            startMonth: 'start month',
        },
        sortBy: { daysRunning: 'days running', startDate: 'start date', versions: 'versions', euReach: 'EU reach' },
        order: { desc: 'descending', asc: 'ascending' },
        unit: { days: '{value} days' },
    },
    it: {
        period: { month: 'mese', week: 'settimana' },
        status: { any: 'tutti', running: 'ancora in corso', stopped: 'fermati' },
        groupBy: {
            none: 'nessuno (elenco di annunci)',
            advertiser: 'inserzionista',
            format: 'formato',
            platform: 'piattaforma',
            offer: 'offerta',
            angle: 'leva del messaggio',
            cta: "invito all'azione",
            domain: 'sito di arrivo',
            startMonth: 'mese di avvio',
        },
        sortBy: {
            daysRunning: 'giorni di attività',
            startDate: 'data di inizio',
            versions: 'versioni',
            euReach: 'copertura UE',
        },
        order: { desc: 'decrescente', asc: 'crescente' },
        unit: { days: '{value} giorni' },
    },
};

/** Settings holding codes of the data. */
const CODED: Record<string, LabelKind> = {
    offer: 'offer',
    offers: 'offer',
    angles: 'angle',
    formats: 'format',
    platforms: 'platform',
};
/** Longest list of values written in full; the rest is counted. */
const MAX_LISTED = 6;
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
    const words = VALUES[lang];
    const num = (v: unknown) => formatNumber(v, 'decimal', locale.numberLocale);
    const list = (v: unknown, each: (x: unknown) => string) => {
        if (!Array.isArray(v)) return each(v);
        const shown = v.slice(0, MAX_LISTED).map(each).join(', ');
        return v.length > MAX_LISTED ? `${shown}… (+${num(v.length - MAX_LISTED)})` : shown;
    };

    const value = (name: string, v: unknown): string => {
        const kind = CODED[name];
        if (kind) return list(v, (x) => codeLabel(kind, String(x), locale));
        if (name === 'minDays') return words.unit!.days!.replace('{value}', num(v));
        if (name === 'startedFrom' || name === 'startedTo') return formatDate(String(v), locale.numberLocale);
        if (words[name]) return words[name][String(v)] ?? String(v);
        return list(v, (x) => (typeof x === 'number' ? num(x) : String(x)));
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
