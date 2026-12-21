/**
 * Fixed texts of the report page in Italian and English (data-model.md Testi fissi, FR-013).
 * No digits: numbers are inserted by code. Shared by Node and the page.
 */
import type { UserNoteCode } from '../compose/types.js';
import type { TextsLanguage } from './types.js';

export const PAGE_TEXT_KEYS = [
    'header.title',
    'header.source.search',
    'header.source.dataset',
    'header.places',
    'header.generated',
    'header.filters',
    'header.noFilters',
    'footer.notes',
    'footer.generated',
    'footer.provenance',
    'table.empty',
    'table.previous',
    'table.next',
    'table.page',
    'table.sort',
    'chart.empty',
    'chart.other',
    'map.notShown',
    'map.neutral',
    'map.zoomIn',
    'map.zoomOut',
    'map.attribution',
    'map.highlighted',
    'zoneMap.noValue',
    'zoneMap.notShown',
    'zoneMap.legend',
    'weekGrid.inactive',
    'weekGrid.uncovered',
    'weekGrid.notShown',
    'weekGrid.legend',
    'section.unavailable',
    'noscript',
] as const;
export type PageTextKey = (typeof PAGE_TEXT_KEYS)[number];

/** `{name}` marks a value inserted by code. */
export const PAGE_TEXTS: Record<TextsLanguage, Record<PageTextKey, string>> = {
    en: {
        'header.title': 'Google Maps market report',
        'header.source.search': 'Search: {terms} in {location}',
        'header.source.dataset': 'Dataset: {datasetId}',
        'header.filters': 'Settings used',
        'header.noFilters': 'all places, no filter',
        'header.places': '{count} places analyzed',
        'header.generated': 'Generated on {date}',
        'footer.notes': 'Notes',
        'footer.generated': 'Text written by the AI composer',
        'footer.provenance':
            'Data from Google Maps, collected with the Google Maps Scraper on Apify. Every number is computed by code; the AI only chooses the layout and writes the text.',
        'table.empty': 'No data',
        'table.previous': 'Previous',
        'table.next': 'Next',
        'table.page': 'Page {page} of {pages}',
        'table.sort': 'Sort by {column}',
        'chart.empty': 'No data',
        'chart.other': 'Other ({count})',
        'map.notShown': '{count} places without valid coordinates are not shown',
        'map.neutral': 'Street map not available: places on a plain background',
        'map.zoomIn': 'Zoom in',
        'map.zoomOut': 'Zoom out',
        'map.attribution': 'OpenFreeMap © OpenMapTiles · Data from OpenStreetMap',
        'map.highlighted': 'Highlighted: the first places in priority order',
        'zoneMap.noValue': 'Not rated',
        'zoneMap.notShown': '{count} zones without valid bounds are not shown',
        'zoneMap.legend': 'Zone colors',
        'weekGrid.inactive': 'Usually closed',
        'weekGrid.uncovered': 'Uncovered band',
        'weekGrid.notShown': '{count} rows without a valid day and hour are not shown',
        'weekGrid.legend': 'Hour colors',
        'section.unavailable': 'This section is not available',
        noscript: 'This report needs JavaScript to be shown.',
    },
    it: {
        'header.title': 'Report di mercato da Google Maps',
        'header.source.search': 'Ricerca: {terms} a {location}',
        'header.source.dataset': 'Dataset: {datasetId}',
        'header.filters': 'Impostazioni usate',
        'header.noFilters': 'tutte le attività, nessun filtro',
        'header.places': '{count} attività analizzate',
        'header.generated': 'Generato il {date}',
        'footer.notes': 'Note',
        'footer.generated': 'Testo scritto dal compositore AI',
        'footer.provenance':
            "Dati da Google Maps, raccolti con il Google Maps Scraper su Apify. Ogni numero è calcolato dal codice; l'AI sceglie solo l'impaginazione e scrive i testi.",
        'table.empty': 'Nessun dato',
        'table.previous': 'Precedente',
        'table.next': 'Successiva',
        'table.page': 'Pagina {page} di {pages}',
        'table.sort': 'Ordina per {column}',
        'chart.empty': 'Nessun dato',
        'chart.other': 'Altre ({count})',
        'map.notShown': '{count} attività senza coordinate valide non sono mostrate',
        'map.neutral': 'Mappa stradale non disponibile: attività su sfondo neutro',
        'map.zoomIn': 'Ingrandisci',
        'map.zoomOut': 'Riduci',
        'map.attribution': 'OpenFreeMap © OpenMapTiles · Dati da OpenStreetMap',
        'map.highlighted': 'Evidenziate: le prime attività in ordine di priorità',
        'zoneMap.noValue': 'Non valutata',
        'zoneMap.notShown': '{count} zone senza confini validi non sono mostrate',
        'zoneMap.legend': 'Colori delle zone',
        'weekGrid.inactive': 'Di solito chiuso',
        'weekGrid.uncovered': 'Fascia scoperta',
        'weekGrid.notShown': '{count} righe senza giorno e ora validi non sono mostrate',
        'weekGrid.legend': 'Colori delle ore',
        'section.unavailable': 'Questa sezione non è disponibile',
        noscript: 'Per vedere questo report serve JavaScript.',
    },
};

/** Note messages in the page language; English matches src/compose/notes.ts. */
export const NOTE_TEXTS: Record<TextsLanguage, Record<UserNoteCode, string>> = {
    en: {
        'no-module-available': 'No analysis can run on this dataset.',
        'question-not-covered':
            'Part of the question is not covered by the available analyses; the standard report is shown.',
        'category-not-found': 'A category in the question is not present in the data.',
        'module-unavailable': 'The analysis needed for the question cannot run on this dataset.',
        'selection-fallback': 'The question could not be turned into a valid analysis; the standard report is shown.',
        'layout-fallback': 'The custom layout could not be validated; a standard layout is shown.',
        'llm-unavailable': 'The language model was not available; the standard report or layout is shown.',
        'input-too-large': 'The request for the language model was too large; the standard report or layout is shown.',
        'render-fallback': 'The custom layout could not be displayed; a standard layout is shown.',
        'map-basemap-unavailable': 'The street map could not be loaded; places are shown on a plain background.',
        'question-number-unused': 'Some numbers in the question were not applied as filters; check the settings used:',
        'run-params-invalid': 'This requested analysis could not be set up and is not shown:',
        'run-params-default': 'This analysis uses its default settings because the request limit was reached:',
        'spending-limit-reduced':
            'Fewer places were collected than requested, to stay within your maximum cost per run:',
    },
    it: {
        'no-module-available': 'Su questo dataset non si può eseguire nessuna analisi.',
        'question-not-covered':
            'Una parte della domanda non è coperta dalle analisi disponibili; viene mostrato il report standard.',
        'category-not-found': 'Una categoria della domanda non è presente nei dati.',
        'module-unavailable': "L'analisi necessaria per la domanda non si può eseguire su questo dataset.",
        'selection-fallback':
            "Non è stato possibile trasformare la domanda in un'analisi valida; viene mostrato il report standard.",
        'layout-fallback':
            "Non è stato possibile validare l'impaginazione personalizzata; viene mostrata quella standard.",
        'llm-unavailable':
            "Il modello linguistico non era disponibile; viene mostrato il report o l'impaginazione standard.",
        'input-too-large':
            "La richiesta al modello linguistico era troppo grande; viene mostrato il report o l'impaginazione standard.",
        'render-fallback':
            "Non è stato possibile mostrare l'impaginazione personalizzata; viene mostrata quella standard.",
        'map-basemap-unavailable':
            'Non è stato possibile caricare la mappa stradale; le attività sono su sfondo neutro.',
        'question-number-unused':
            'Alcuni numeri della domanda non sono stati applicati come filtri; controlla le impostazioni usate:',
        'run-params-invalid': 'Questa analisi richiesta non si è potuta impostare e non viene mostrata:',
        'run-params-default':
            'Questa analisi usa le impostazioni predefinite perché è stato raggiunto il limite di richieste:',
        'spending-limit-reduced':
            'Sono state raccolte meno attività di quelle richieste, per restare nel costo massimo per run:',
    },
};

/** Replaces `{name}` with values; values are plain text (the page inserts them as text nodes). */
export function fillText(template: string, values: Record<string, string> = {}): string {
    return template.replace(/\{(\w+)\}/g, (m, name: string) => values[name] ?? m);
}
