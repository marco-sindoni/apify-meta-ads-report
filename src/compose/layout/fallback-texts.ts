/**
 * Texts of the fallback layout in the report language (008 review: every report entirely in its language).
 * English comes from the module declarations; other languages from these tables, complete for every
 * headline, aggregate, table and shown column (tested). No digits: the layout validator refuses them.
 */
import type { ModuleId } from '../../data/types.js';

export interface ModuleFallbackTexts {
    title: string;
    headline: Record<string, string>;
    aggregates: Record<string, string>;
    tables: Record<string, string>;
    columns: Record<string, string>;
}

export interface FallbackTexts {
    map: string;
    notes: string;
    note: string;
    places: string;
    /** "{title}, {ordinal} view" for a second run of the same module. */
    view: string;
    ordinals: readonly string[];
    another: string;
    modules?: Partial<Record<ModuleId, ModuleFallbackTexts>>;
}

export const FALLBACK_TEXTS: Record<'en' | 'it', FallbackTexts> = {
    en: {
        map: 'Map',
        notes: 'Notes',
        note: 'Note',
        places: 'Places',
        view: '{title}, {ordinal} view',
        ordinals: ['first', 'second', 'third', 'fourth', 'fifth'],
        another: 'another',
    },
    it: {
        map: 'Mappa',
        notes: 'Note',
        note: 'Nota',
        places: 'Attività',
        view: '{title}, {ordinal} vista',
        ordinals: ['prima', 'seconda', 'terza', 'quarta', 'quinta'],
        another: 'altra',
        modules: {
            leads: {
                title: 'Contatti prioritari',
                headline: {
                    leadCount: 'Contatti trovati',
                    noWebsite: 'Senza sito web',
                    unclaimed: 'Schede non rivendicate',
                    noContact: 'Nessun contatto noto',
                },
                aggregates: { byGap: 'Per lacuna', byCategory: 'Per categoria' },
                tables: { all: 'Dettaglio' },
                columns: {
                    rank: 'Posizione',
                    name: 'Nome',
                    category: 'Categoria',
                    score: 'Punteggio',
                    gaps: 'Lacune',
                    contact: 'Contatto',
                    reviewsCount: 'Recensioni',
                    rating: 'Valutazione',
                },
            },
            density: {
                title: 'Zone poco servite',
                headline: {
                    underservedZones: 'Zone poco servite',
                    judgeableZones: 'Zone confrontate',
                    possibleGaps: 'Possibili vuoti',
                    cellSizeMeters: 'Dimensione zona, metri',
                },
                aggregates: { byZone: 'Per zona' },
                tables: { ranking: 'Classifica', zones: 'Zone', gaps: 'Possibili vuoti' },
                columns: {
                    rank: 'Posizione',
                    score: 'Punteggio',
                    reasons: 'Motivi',
                    label: 'Zona',
                    places: 'Attività',
                    offer: 'Offerta',
                    context: 'Altre attività',
                    offerDensity: 'Offerta per chilometro quadrato',
                    reviewsPerPlace: 'Recensioni per attività',
                    avgRating: 'Valutazione media',
                    reviews: 'Recensioni',
                    ref: 'Zona',
                    populatedNeighbors: 'Zone vicine con attività',
                    lat: 'Latitudine',
                    lng: 'Longitudine',
                    south: 'Sud',
                    west: 'Ovest',
                    north: 'Nord',
                    east: 'Est',
                },
            },
            hours: {
                title: 'Orari scoperti',
                headline: {
                    uncoveredBands: 'Fasce orarie scoperte',
                    sundayShare: 'Aperte la domenica',
                    lateShare: 'Aperte la sera tardi',
                    open24hPlaces: 'Aperte giorno e notte',
                },
                aggregates: { byDay: 'Per giorno' },
                tables: { bands: 'Fasce scoperte', week: 'Settimana', coverers: 'Chi copre le fasce' },
                columns: {
                    band: 'Fascia',
                    score: 'Punteggio',
                    reasons: 'Motivi',
                    openShare: 'Quota aperte',
                    bestDayShare: 'Quota nel giorno migliore',
                    contextShare: 'Quota altre attività',
                    openMin: 'Meno aperte',
                    base: 'Con orari leggibili',
                    name: 'Nome',
                    bandsCovered: 'Fasce coperte',
                    weeklyHours: 'Ore settimanali',
                    sunday: 'Domenica',
                    late: 'Sera tardi',
                    allDay: 'Giorno e notte',
                    category: 'Categoria',
                    rating: 'Valutazione',
                },
            },
            explore: {
                title: 'Esplora i dati',
                headline: {
                    matchedPlaces: 'Attività trovate',
                    matchedShare: 'Quota sul totale',
                    avgRating: 'Valutazione media',
                    groupCount: 'Gruppi',
                },
                aggregates: { byGroup: 'Attività per gruppo' },
                tables: { groups: 'Gruppi', places: 'Attività trovate' },
                columns: {
                    label: 'Gruppo',
                    count: 'Attività',
                    share: 'Quota',
                    avgRating: 'Valutazione media',
                    totalReviews: 'Recensioni totali',
                    medianReviews: 'Recensioni mediane',
                    websiteShare: 'Con sito web',
                    claimedShare: 'Schede rivendicate',
                    name: 'Nome',
                    category: 'Categoria',
                    rating: 'Valutazione',
                    reviewsCount: 'Recensioni',
                    website: 'Sito web',
                    phone: 'Telefono',
                    claimed: 'Scheda rivendicata',
                    postalCode: 'CAP',
                },
            },
        },
    },
};
