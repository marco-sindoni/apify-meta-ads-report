/**
 * Fixed module labels in the report language (008 review). Modules write English labels with a code
 * (summary and places.json stay English); the page shows them translated. Scraped labels are
 * UntrustedText objects, never plain strings, so they are never touched here.
 */
import type { ReasonCode as ZoneReasonCode } from '../modules/density/schema.js';
import { FIELD_LABELS, GROUP_LABELS, type FieldCode, type GroupLabelCode } from '../modules/explore/schema.js';
import type { ReasonCode as HourReasonCode } from '../modules/hours/schema.js';
import type { GapCode } from '../modules/leads/params.js';
import { decodeWeekband } from '../modules/weekband.js';
import { formatWeekband } from './format.js';
import type { ReportLocale, TextsLanguage } from './types.js';

/** `other`: the remainder row of the leads category aggregate. */
type FixedLabelCode = GapCode | ZoneReasonCode | HourReasonCode | 'other' | GroupLabelCode | FieldCode;

export const FIXED_LABELS: Record<TextsLanguage, Record<FixedLabelCode, string>> = {
    en: {
        noWebsite: 'No website',
        unclaimed: 'Unclaimed Google listing',
        noPhone: 'No phone number',
        noHours: 'No opening hours',
        lowRating: 'Low rating with many reviews',
        noOffer: 'None of the searched category among the places of the zone',
        lowShare: 'Searched category under-represented compared with the area',
        highDemand: 'Many reviews per place compared with the area',
        dayDrop: 'Fewer open than on other days at the same hour',
        contextDrop: 'Other businesses open, few of the searched ones',
        other: 'Other categories',
        ...GROUP_LABELS,
        ...FIELD_LABELS,
    },
    it: {
        noWebsite: 'Senza sito web',
        unclaimed: 'Scheda Google non rivendicata',
        noPhone: 'Senza numero di telefono',
        noHours: 'Senza orari di apertura',
        lowRating: 'Valutazione bassa con molte recensioni',
        noOffer: 'Nessuna attività della categoria cercata fra quelle della zona',
        lowShare: "Categoria cercata poco presente rispetto all'area",
        highDemand: "Molte recensioni per attività rispetto all'area",
        dayDrop: 'Meno aperti che negli altri giorni alla stessa ora',
        contextDrop: 'Altre attività aperte, poche di quelle cercate',
        other: 'Altre categorie',
        ratingBelow3: 'Sotto 3',
        rating3: '3–3,9',
        rating4: '4–4,4',
        rating45: '4,5–5',
        reviews0: 'Nessuna recensione',
        reviews1: '1–9',
        reviews10: '10–99',
        reviews100: '100–999',
        reviews1000: '1.000+',
        yes: 'Sì',
        no: 'No',
        notGiven: 'Non indicato',
        others: 'Altri',
        'field.rating': 'valutazione',
        'field.reviewsCount': 'numero di recensioni',
        'field.claimed': 'stato della scheda',
        'field.postalCode': 'CAP',
        'field.neighborhood': 'quartiere',
        'field.website': 'sito web',
        'field.phone': 'numero di telefono',
        'field.hours': 'orari di apertura',
        'field.category': 'categoria',
    },
};

/** Values of the leads `contact` column (codes shown as text). */
export const CONTACT_TEXTS: Record<TextsLanguage, Record<string, string>> = {
    en: { phone: 'Phone', website: 'Website', none: 'None' },
    it: { phone: 'Telefono', website: 'Sito web', none: 'Nessuno' },
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export const fixedLabel = (language: TextsLanguage, code: unknown): string | undefined =>
    typeof code === 'string' && Object.hasOwn(FIXED_LABELS[language], code)
        ? FIXED_LABELS[language][code as FixedLabelCode]
        : undefined;

/** Day 0 = Monday, full name in the report locale. */
const weekdayName = (day: number, numberLocale: string) =>
    new Intl.DateTimeFormat(numberLocale, { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2024, 0, 1 + day));

/**
 * Replaces plain-string labels that the renderer can rebuild: `{code, label}` (gaps, reasons),
 * aggregate rows `{key, label, count}` with a fixed code, rows with a valid `band` (time bands),
 * for a `.byDay` aggregate, day keys "0"–"6", and the `contact` codes of leads.
 */
export function localizeLabels(dataKey: string, value: unknown, locale: ReportLocale): unknown {
    const visit = (v: unknown): unknown => {
        if (Array.isArray(v)) return v.map(visit);
        if (!isRecord(v)) return v;
        const out = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, visit(x)]));
        if (typeof out.contact === 'string' && Object.hasOwn(CONTACT_TEXTS[locale.texts], out.contact)) {
            out.contact = CONTACT_TEXTS[locale.texts][out.contact];
        }
        if (typeof out.label !== 'string') return out;
        const byCode =
            fixedLabel(locale.texts, out.code) ??
            (typeof out.count === 'number' ? fixedLabel(locale.texts, out.key) : undefined);
        if (byCode !== undefined) return { ...out, label: byCode };
        if (typeof out.band === 'number' && decodeWeekband(out.band) !== null) {
            return { ...out, label: formatWeekband(out.band, locale.numberLocale) };
        }
        if (dataKey.endsWith('.byDay') && typeof out.key === 'string' && /^[0-6]$/.test(out.key)) {
            return { ...out, label: weekdayName(Number(out.key), locale.numberLocale) };
        }
        return out;
    };
    return visit(value);
}
