/**
 * Module notes in the report language (008 review). Modules write English messages, kept in the summary;
 * the page shows them translated by module and code, with the numbers of `values` formatted in the
 * report locale. English pages keep the module message.
 */
import type { DENSITY_NOTE_CODES } from '../modules/density/schema.js';
import type { EXPLORE_NOTE_CODES } from '../modules/explore/schema.js';
import type { HOURS_NOTE_CODES } from '../modules/hours/schema.js';
import type { LEADS_NOTE_CODES } from '../modules/leads/schema.js';
import type { ModuleId } from '../data/types.js';
import { formatNumber } from './format.js';
import { fixedLabel } from './labels.js';
import { fillText } from './texts.js';
import type { ReportLocale, TextsLanguage } from './types.js';

type Codes<T extends readonly string[]> = Record<T[number], string>;

interface ModuleNoteTexts {
    leads: Codes<typeof LEADS_NOTE_CODES>;
    density: Codes<typeof DENSITY_NOTE_CODES>;
    hours: Codes<typeof HOURS_NOTE_CODES>;
    explore: Codes<typeof EXPLORE_NOTE_CODES>;
}

export const MODULE_NOTE_TEXTS: Partial<Record<TextsLanguage, ModuleNoteTexts>> = {
    it: {
        leads: {
            'no-leads': 'Nessuna attività ha una delle lacune scelte: nessun contatto trovato.',
            'no-matching-category': 'Nessuna attività ha una delle categorie richieste.',
            'all-filtered-out': 'Nessuna attività ha almeno {minReviews} recensioni.',
            'gap-not-evaluable':
                'La lacuna "{gap}" non è stata valutata: il campo "{field}" non è stato raccolto per nessuna attività.',
        },
        density: {
            'relative-measure':
                'Le zone sono confrontate solo con il resto dell\'area raccolta: mancano i dati sulla popolazione, quindi "poco servita" è relativo alle attività trovate.',
            'no-context':
                'Non è stato possibile il confronto con altre categorie: ogni attività conta come offerta e si confrontano solo le recensioni per attività.',
            'no-matching-category':
                'Nessuna attività ha una delle categorie richieste: nessuna classifica delle zone poco servite.',
            'too-few-zones':
                'Troppe poche attività o zone da confrontare ({places} attività, {zones} zone con almeno {minPlaces} attività): nessuna classifica delle zone poco servite.',
            'isolated-excluded': '{count} attività lontane da tutte le altre sono state escluse dalle zone.',
            'possibly-incomplete':
                "La raccolta potrebbe non coprire tutta l'area (è stato raggiunto il limite di attività): le zone ai bordi sono meno affidabili.",
            'possible-gaps':
                '{count} zone vuote sono circondate da zone con attività: possono essere parchi, acqua o aree senza residenti, quindi vanno verificate prima di trarre conclusioni.',
            'cell-size-raised':
                'La dimensione delle zone è stata portata a {size} m per restare entro {maxZones} zone.',
        },
        hours: {
            'declared-hours':
                'Gli orari sono quelli regolari dichiarati su Google Maps: niente festività, chiusure straordinarie o affluenza.',
            'no-context':
                'Non è stato possibile il confronto con altre categorie: ogni ora è confrontata solo con la stessa ora negli altri giorni.',
            'no-matching-category':
                'Nessuna attività ha una delle categorie richieste: nessuna classifica delle fasce orarie.',
            'too-few-places':
                'Troppe poche attività con orari leggibili per un confronto ({places}, ne servono almeno {minPlaces}): nessuna classifica delle fasce orarie.',
            'hours-missing':
                '{count} attività non hanno orari o hanno giorni illeggibili: sono escluse da quei giorni, non contate come chiuse.',
            'no-uncovered':
                'Nessuna fascia oraria risulta scoperta: le attività cercate sono aperte quando lo sono le altre.',
            filtered:
                'Sono stati classificati solo i giorni e le ore richiesti; la griglia settimanale mostra tutta la settimana.',
        },
        explore: {
            'no-match': 'Nessuna attività corrisponde ai filtri.',
            'missing-values': '{count} attività sono state escluse perché manca il dato: {field}.',
            'field-not-collected':
                'Il dato "{field}" non è stato raccolto per nessuna attività: quel filtro non è stato applicato.',
            'group-field-sparse':
                '{count} attività non hanno il dato "{field}" e sono raggruppate come "Non indicato" (il dato è noto per il {coverage}% di quelle trovate).',
            'small-groups-excluded':
                'Sono stati esclusi {groups} gruppi con meno di {minGroupSize} attività ({places} attività in tutto).',
            'groups-merged': '{groups} gruppi più piccoli oltre i primi {maxGroups} sono riuniti in "Altri".',
            'few-places': '{groups} gruppi hanno meno di {fewPlaces} attività: le loro medie non sono affidabili.',
            'collection-incomplete':
                'La raccolta potrebbe essere incompleta (è stato raggiunto il limite di attività): conteggi e quote valgono solo per le attività raccolte.',
        },
    },
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The notes of one run in the report language; unknown modules or codes keep the module message. */
export function localizeNotes(module: ModuleId | undefined, notes: unknown, locale: ReportLocale): unknown {
    const texts = module
        ? (MODULE_NOTE_TEXTS[locale.texts] as Record<string, Record<string, string>> | undefined)?.[module]
        : undefined;
    if (!texts || !Array.isArray(notes)) return notes;
    return notes.map((n) => {
        if (!isRecord(n) || typeof n.code !== 'string' || !Object.hasOwn(texts, n.code)) return n;
        const values = isRecord(n.values) ? n.values : {};
        const filled = Object.fromEntries(
            Object.entries(values).map(([k, v]) => [
                k,
                typeof v === 'number'
                    ? formatNumber(v, 'count', locale.numberLocale)
                    : (fixedLabel(locale.texts, v) ?? String(v)),
            ]),
        );
        return { ...n, message: fillText(texts[n.code]!, filled) };
    });
}
