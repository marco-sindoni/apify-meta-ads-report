/**
 * Fixed texts of the report page in Italian and English (data-model.md Testi fissi, FR-013).
 * No digits: numbers are inserted by code. Shared by Node and the page.
 */
import type { UserNoteCode } from '../compose/types.js';
import type { TextsLanguage } from './types.js';

export const PAGE_TEXT_KEYS = [
    'header.title',
    'header.source.advertisers',
    'header.source.keyword',
    'header.source.keywordAll',
    'header.source.dataset',
    'header.ads',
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
    'link.adLibrary',
    'section.unavailable',
    'noscript',
] as const;
export type PageTextKey = (typeof PAGE_TEXT_KEYS)[number];

/** `{name}` marks a value inserted by code. */
export const PAGE_TEXTS: Record<TextsLanguage, Record<PageTextKey, string>> = {
    en: {
        'header.title': 'Competitor ads report',
        'header.source.advertisers': 'Pages: {names}',
        'header.source.keyword': 'Keyword: {keyword} ({country})',
        'header.source.keywordAll': 'Keyword: {keyword}',
        'header.source.dataset': 'Dataset: {datasetId}',
        'header.filters': 'Settings used',
        'header.noFilters': 'all ads, no filter',
        'header.ads': '{count} ads analyzed',
        'header.generated': 'Generated on {date}',
        'footer.notes': 'Notes',
        'footer.generated': 'Text written by the AI composer',
        'footer.provenance':
            'Public data from the Meta Ad Library, collected with a scraper on Apify. This report is not made or endorsed by Meta. Every number is computed by code; the AI only chooses the layout and writes the text.',
        'table.empty': 'No data',
        'table.previous': 'Previous',
        'table.next': 'Next',
        'table.page': 'Page {page} of {pages}',
        'table.sort': 'Sort by {column}',
        'chart.empty': 'No data',
        'chart.other': 'Other ({count})',
        'link.adLibrary': 'View ad',
        'section.unavailable': 'This section is not available',
        noscript: 'This report needs JavaScript to be shown.',
    },
    it: {
        'header.title': 'Report sugli annunci dei concorrenti',
        'header.source.advertisers': 'Pagine: {names}',
        'header.source.keyword': 'Parola chiave: {keyword} ({country})',
        'header.source.keywordAll': 'Parola chiave: {keyword}',
        'header.source.dataset': 'Dataset: {datasetId}',
        'header.filters': 'Impostazioni usate',
        'header.noFilters': 'tutti gli annunci, nessun filtro',
        'header.ads': '{count} annunci analizzati',
        'header.generated': 'Generato il {date}',
        'footer.notes': 'Note',
        'footer.generated': 'Testo scritto dal compositore AI',
        'footer.provenance':
            "Dati pubblici della Libreria inserzioni di Meta, raccolti con uno scraper su Apify. Report non realizzato né approvato da Meta. Ogni numero è calcolato dal codice; l'AI sceglie solo l'impaginazione e scrive i testi.",
        'table.empty': 'Nessun dato',
        'table.previous': 'Precedente',
        'table.next': 'Successiva',
        'table.page': 'Pagina {page} di {pages}',
        'table.sort': 'Ordina per {column}',
        'chart.empty': 'Nessun dato',
        'chart.other': 'Altri ({count})',
        'link.adLibrary': 'Vedi annuncio',
        'section.unavailable': 'Questa sezione non è disponibile',
        noscript: 'Per vedere questo report serve JavaScript.',
    },
};

/** Note messages in the page language; English matches src/compose/notes.ts. */
export const NOTE_TEXTS: Record<TextsLanguage, Record<UserNoteCode, string>> = {
    en: {
        'no-module-available': 'No analysis can run on this dataset.',
        'question-not-covered':
            'Part of the question is not covered by the available analyses; the report shows what the data can answer.',
        'advertiser-not-found': 'An advertiser in the question is not present in the data.',
        'module-unavailable': 'The analysis needed for the question cannot run on this dataset.',
        'selection-fallback': 'The question could not be turned into a valid analysis; the standard report is shown.',
        'layout-fallback': 'The custom layout could not be validated; a standard layout is shown.',
        'llm-unavailable': 'The language model was not available; the standard report or layout is shown.',
        'input-too-large': 'The request for the language model was too large; the standard report or layout is shown.',
        'render-fallback': 'The custom layout could not be displayed; a standard layout is shown.',
        'question-number-unused': 'Some numbers in the question were not applied as filters; check the settings used:',
        'run-params-invalid': 'This requested analysis could not be set up and is not shown:',
        'run-params-default': 'This analysis uses its default settings because the request limit was reached:',
        'spending-limit-reduced': 'Fewer ads were collected than requested, to stay within your maximum cost per run:',
    },
    it: {
        'no-module-available': 'Su questo dataset non si può eseguire nessuna analisi.',
        'question-not-covered':
            'Una parte della domanda non è coperta dalle analisi disponibili; il report mostra ciò a cui i dati possono rispondere.',
        'advertiser-not-found': 'Un inserzionista della domanda non è presente nei dati.',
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
        'question-number-unused':
            'Alcuni numeri della domanda non sono stati applicati come filtri; controlla le impostazioni usate:',
        'run-params-invalid': 'Questa analisi richiesta non si è potuta impostare e non viene mostrata:',
        'run-params-default':
            'Questa analisi usa le impostazioni predefinite perché è stato raggiunto il limite di richieste:',
        'spending-limit-reduced':
            'Sono stati raccolti meno annunci di quelli richiesti, per restare nel costo massimo per run:',
    },
};

/** Replaces `{name}` with values; values are plain text (the page inserts them as text nodes). */
export function fillText(template: string, values: Record<string, string> = {}): string {
    return template.replace(/\{(\w+)\}/g, (m, name: string) => values[name] ?? m);
}
