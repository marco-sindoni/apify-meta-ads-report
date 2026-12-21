/**
 * Module notes in the report language. Modules write English messages, kept in the summary; the page shows them
 * translated by code, with the numbers of `values` formatted in the report locale. A code means the same thing in
 * every module (tested). English pages keep the module message.
 */
import { formatNumber } from './format.js';
import { fillText } from './texts.js';
import type { ReportLocale, TextsLanguage } from './types.js';

export const MODULE_NOTE_TEXTS: Partial<Record<TextsLanguage, Record<string, string>>> = {
    it: {
        'no-matching-advertiser': 'Nessun annuncio è degli inserzionisti richiesti.',
        'single-ad-advertisers':
            'Alcuni inserzionisti ({count}) hanno un solo annuncio: la loro durata mediana dice poco.',
        'repeated-texts':
            'Annunci non elencati perché ripetono il testo di un altro annuncio dello stesso inserzionista: {count}. La colonna versioni li conta.',
        'no-active-ads': 'Nessuno di questi annunci è ancora in corso.',
        'all-filtered-out': 'Nessun annuncio in corso dura da almeno {minDays} giorni.',
        'older-ads-outside-calendar':
            '{count} annunci sono partiti prima del primo periodo mostrato e non sono nel calendario.',
        'only-active-ads':
            'Sono stati raccolti solo annunci ancora in corso: mancano i lanci degli annunci già fermati, quindi i periodi passati sono sottostimati.',
        'ads-without-text': "{count} annunci non hanno un testo leggibile e sono esclusi dall'analisi dei messaggi.",
        'keyword-detection':
            'Offerte e leve sono riconosciute dalle parole del testo, non da immagini o video: qualcuna può mancare.',
        'offer-not-found': "Nessun annuncio usa l'offerta richiesta.",
        'no-reach-data': 'Nessuno di questi annunci ha dati di copertura per UE o Regno Unito.',
        'reach-eu-uk-only':
            'Meta pubblica la copertura solo per gli annunci mostrati in UE o Regno Unito. La stessa persona può essere contata una volta per annuncio: le somme non sono persone uniche.',
        'ads-without-reach': '{count} annunci non hanno dati di copertura e sono esclusi.',
        'no-match': 'Nessun annuncio corrisponde ai filtri.',
        'multi-value-groups':
            'Un annuncio può stare in più gruppi, quindi la somma dei gruppi può superare gli annunci trovati.',
        'ads-without-group': '{count} annunci trovati non hanno un valore per questo raggruppamento.',
        'groups-cut': 'Sono mostrati solo i primi {shown} gruppi su {total}.',
        'collection-incomplete':
            'È stato raggiunto il limite di annunci: conteggi e quote valgono solo per gli annunci raccolti.',
    },
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The notes of one run in the report language; unknown codes keep the module message. */
export function localizeNotes(notes: unknown, locale: ReportLocale): unknown {
    const texts = MODULE_NOTE_TEXTS[locale.texts];
    if (!texts || !Array.isArray(notes)) return notes;
    return notes.map((n) => {
        if (!isRecord(n) || typeof n.code !== 'string' || !Object.hasOwn(texts, n.code)) return n;
        const values = isRecord(n.values) ? n.values : {};
        const filled = Object.fromEntries(
            Object.entries(values).map(([k, v]) => [
                k,
                typeof v === 'number' ? formatNumber(v, 'count', locale.numberLocale) : String(v),
            ]),
        );
        return { ...n, message: fillText(texts[n.code]!, filled) };
    });
}
