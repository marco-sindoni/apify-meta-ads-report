/**
 * Codes of the modules in the report language. Modules write English codes (summary and ads.json stay English);
 * the page shows them translated. Only the columns listed here are read: scraped text is never touched.
 */
import type { AdFormat, AngleCode, OfferCode, Platform } from '../data/types.js';
import type { ReportLocale, TextsLanguage } from './types.js';

export type LabelKind = 'offer' | 'angle' | 'format' | 'platform' | 'gender' | 'country' | 'age' | 'cta';

interface CodeTexts {
    offer: Record<OfferCode, string>;
    angle: Record<AngleCode, string>;
    format: Record<AdFormat, string>;
    platform: Record<Platform, string>;
    gender: Record<'female' | 'male' | 'unknown', string>;
}

const PLATFORM_NAMES = {
    facebook: 'Facebook',
    instagram: 'Instagram',
    messenger: 'Messenger',
    audience_network: 'Audience Network',
    threads: 'Threads',
    whatsapp: 'WhatsApp',
};

export const CODE_TEXTS: Record<TextsLanguage, CodeTexts> = {
    en: {
        offer: {
            percentDiscount: 'Percent discount',
            priceShown: 'Price shown',
            freeShipping: 'Free shipping',
            freeTrial: 'Free trial or returns',
            installments: 'Installments',
            promoCode: 'Promo code',
            limitedTime: 'Limited time',
            newArrival: 'New arrival',
            gift: 'Gift',
            guarantee: 'Guarantee',
        },
        angle: {
            quality: 'Quality',
            price: 'Price',
            convenience: 'Convenience',
            socialProof: 'Social proof',
            urgency: 'Urgency',
            sustainability: 'Sustainability',
        },
        format: { image: 'Image', video: 'Video', carousel: 'Carousel', dynamic: 'Dynamic (catalog)', other: 'Other' },
        platform: PLATFORM_NAMES,
        gender: { female: 'Women', male: 'Men', unknown: 'Unknown' },
    },
    it: {
        offer: {
            percentDiscount: 'Sconto percentuale',
            priceShown: 'Prezzo in vista',
            freeShipping: 'Spedizione gratuita',
            freeTrial: 'Prova o reso gratuito',
            installments: 'Pagamento a rate',
            promoCode: 'Codice sconto',
            limitedTime: 'Tempo limitato',
            newArrival: 'Novità',
            gift: 'Regalo',
            guarantee: 'Garanzia',
        },
        angle: {
            quality: 'Qualità',
            price: 'Prezzo',
            convenience: 'Comodità',
            socialProof: 'Prova sociale',
            urgency: 'Urgenza',
            sustainability: 'Sostenibilità',
        },
        format: {
            image: 'Immagine',
            video: 'Video',
            carousel: 'Carosello',
            dynamic: 'Dinamico (catalogo)',
            other: 'Altro',
        },
        platform: PLATFORM_NAMES,
        gender: { female: 'Donne', male: 'Uomini', unknown: 'Non indicato' },
    },
};

/** Meta's buttons (scraped in English), by lower-case text; an unknown one is shown as it is. */
const CTA_IT: Record<string, string> = {
    'shop now': 'Acquista ora',
    'learn more': 'Scopri di più',
    'see details': 'Vedi dettagli',
    'get directions': 'Ottieni indicazioni',
    'send whatsapp message': 'Messaggio WhatsApp',
    'send message': 'Invia messaggio',
    'sign up': 'Iscriviti',
    subscribe: 'Abbonati',
    'book now': 'Prenota ora',
    'contact us': 'Contattaci',
    'get offer': 'Ottieni offerta',
    'get quote': 'Richiedi preventivo',
    'apply now': 'Candidati ora',
    'order now': 'Ordina ora',
    'buy now': 'Compra ora',
    'call now': 'Chiama ora',
    download: 'Scarica',
    'install now': 'Installa ora',
    'use app': 'Usa app',
    'play game': 'Gioca',
    'watch more': 'Guarda altri video',
    'watch video': 'Guarda video',
    'listen now': 'Ascolta ora',
    'see menu': 'Vedi menu',
    'get showtimes': 'Vedi orari',
    'request time': 'Richiedi orario',
    'donate now': 'Fai una donazione',
    'buy tickets': 'Acquista biglietti',
    'get access': 'Ottieni accesso',
    'view instagram profile': 'Vedi profilo Instagram',
    'visit instagram profile': 'Visita profilo Instagram',
    'visit profile': 'Visita profilo',
    'like page': 'Mi piace',
    'open link': 'Apri link',
    'shop with whatsapp': 'Acquista su WhatsApp',
    'get updates': 'Ricevi aggiornamenti',
    'get promotions': 'Ricevi promozioni',
    save: 'Salva',
    interested: 'Mi interessa',
};

/** Columns holding codes; `offers` and `platforms` hold several, comma separated. */
const COLUMN_KINDS: Record<string, LabelKind> = {
    offer: 'offer',
    offers: 'offer',
    topOffer: 'offer',
    angle: 'angle',
    topAngle: 'angle',
    format: 'format',
    topFormat: 'format',
    platforms: 'platform',
    country: 'country',
    topCountry: 'country',
    age: 'age',
    topAge: 'age',
    cta: 'cta',
    topCta: 'cta',
};

/** Aggregates whose keys are codes. */
const AGGREGATE_KINDS: Record<string, LabelKind> = {
    formats: 'format',
    platforms: 'platform',
    offerCounts: 'offer',
    genders: 'gender',
    ctaCounts: 'cta',
};

const isLabelKind = (v: unknown): v is LabelKind =>
    typeof v === 'string' && ['offer', 'angle', 'format', 'platform', 'gender', 'country', 'age', 'cta'].includes(v);

function countryName(code: string, locale: ReportLocale): string {
    if (!/^[A-Z]{2}$/.test(code)) return code;
    try {
        return new Intl.DisplayNames([locale.numberLocale], { type: 'region' }).of(code) ?? code;
    } catch {
        return code;
    }
}

/** The label of one code in the report language; an unknown code is shown as it is. */
export function codeLabel(kind: LabelKind, code: string, locale: ReportLocale): string {
    if (kind === 'country') return countryName(code, locale);
    if (kind === 'age') return /^unknown$/i.test(code) ? CODE_TEXTS[locale.texts].gender.unknown : code;
    if (kind === 'cta') return locale.texts === 'it' ? (CTA_IT[code.toLowerCase()] ?? code) : code;
    const texts: Record<string, string> = CODE_TEXTS[locale.texts][kind];
    return Object.hasOwn(texts, code) ? texts[code]! : code;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Translates the codes of one data key: coded columns of table rows, labels of coded aggregates, and labels of the
 * explore groups by the row's `kind`.
 */
export function localizeLabels(dataKey: string, value: unknown, locale: ReportLocale): unknown {
    if (!Array.isArray(value)) return value;
    const aggregate = AGGREGATE_KINDS[dataKey.slice(dataKey.lastIndexOf('.') + 1)];
    const list = (kind: LabelKind, text: string) =>
        text
            .split(', ')
            .filter((c) => c !== '')
            .map((c) => codeLabel(kind, c, locale))
            .join(', ');
    return value.map((row) => {
        if (!isRecord(row)) return row;
        const out: Record<string, unknown> = { ...row };
        for (const [column, kind] of Object.entries(COLUMN_KINDS)) {
            if (typeof out[column] === 'string') out[column] = list(kind, out[column]);
        }
        const kind = aggregate ?? (isLabelKind(row.kind) ? row.kind : undefined);
        if (kind && typeof out.label === 'string') out.label = codeLabel(kind, out.label, locale);
        return out;
    });
}
