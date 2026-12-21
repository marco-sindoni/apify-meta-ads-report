/**
 * Texts of the fallback layout in the report language (every report entirely in its language).
 * English titles come from the module declarations; Italian ones from these tables, complete for every
 * headline, aggregate, table and column (tested). No digits: the layout validator refuses them.
 */
import type { ModuleId } from '../../data/types.js';

export interface ModuleFallbackTexts {
    title: string;
    headline: Record<string, string>;
    aggregates: Record<string, string>;
    tables: Record<string, string>;
}

export interface FallbackTexts {
    notes: string;
    note: string;
    ads: string;
    /** "{title}, {ordinal} view" for a second run of the same module. */
    view: string;
    ordinals: readonly string[];
    another: string;
    /** Column labels: a column name means the same thing in every module. English: only where the name is not enough. */
    columns: Record<string, string>;
    modules?: Partial<Record<ModuleId, ModuleFallbackTexts>>;
}

export const FALLBACK_TEXTS: Record<'en' | 'it', FallbackTexts> = {
    en: {
        notes: 'Notes',
        note: 'Note',
        ads: 'Ads',
        view: '{title}, {ordinal} view',
        ordinals: ['first', 'second', 'third', 'fourth', 'fifth'],
        another: 'another',
        columns: {
            newLast30: 'New in the last month',
            startedLast30: 'Started in the last month',
            startedLast90: 'Started in the last quarter',
            over30: 'Running for over a month',
            over90: 'Running for over a quarter',
            active: 'Running',
            activeAds: 'Running ads',
            stillRunning: 'Still running',
            medianDays: 'Median days running',
            maxDays: 'Longest run, days',
            longestDays: 'Longest run, days',
            videoShare: 'Video',
            imageShare: 'Image',
            carouselShare: 'Carousel',
            dynamicShare: 'Dynamic',
            instagramShare: 'On Instagram',
            facebookShare: 'On Facebook',
            offerShare: 'With an offer',
            topFormat: 'Main format',
            topCta: 'Main call to action',
            cta: 'Call to action',
            topDomain: 'Main landing domain',
            euReach: 'EU and UK reach',
            igFollowers: 'Instagram followers',
            femaleShare: 'Women',
            maleShare: 'Men',
            female: 'Women',
            male: 'Men',
            libraryUrl: 'Ad Library',
            started: 'Ads started',
            label: 'Group',
        },
    },
    it: {
        notes: 'Note',
        note: 'Nota',
        ads: 'Annunci',
        view: '{title}, {ordinal} vista',
        ordinals: ['prima', 'seconda', 'terza', 'quarta', 'quinta'],
        another: 'altra',
        columns: {
            rank: 'Posizione',
            advertiser: 'Inserzionista',
            advertiserId: 'Id della pagina',
            advertisers: 'Inserzionisti',
            category: 'Categoria',
            ads: 'Annunci',
            activeAds: 'Annunci in corso',
            active: 'In corso',
            newLast30: "Nuovi nell'ultimo mese",
            medianDays: 'Giorni mediani di attività',
            maxDays: 'Durata massima, giorni',
            longestDays: 'Durata massima, giorni',
            versions: 'Versioni',
            videoShare: 'Video',
            imageShare: 'Immagine',
            carouselShare: 'Carosello',
            dynamicShare: 'Dinamici',
            instagramShare: 'Su Instagram',
            facebookShare: 'Su Facebook',
            offerShare: "Con un'offerta",
            topFormat: 'Formato principale',
            topCta: "Invito all'azione principale",
            topDomain: 'Sito di arrivo principale',
            euReach: 'Copertura UE e Regno Unito',
            igFollowers: 'Follower Instagram',
            daysRunning: 'Giorni di attività',
            startDate: 'Inizio',
            format: 'Formato',
            platforms: 'Piattaforme',
            offers: 'Offerte',
            text: 'Testo',
            cta: "Invito all'azione",
            landingDomain: 'Sito di arrivo',
            libraryUrl: 'Libreria inserzioni',
            id: "Id dell'annuncio",
            over30: 'In corso da oltre un mese',
            over90: 'In corso da oltre un trimestre',
            period: 'Periodo',
            started: 'Annunci avviati',
            stillRunning: 'Ancora in corso',
            peak: 'Picco',
            startedLast30: "Avviati nell'ultimo mese",
            startedLast90: "Avviati nell'ultimo trimestre",
            busiestPeriod: 'Periodo con più avvii',
            busiestCount: 'Avvii in quel periodo',
            lastStart: 'Ultimo avvio',
            offer: 'Offerta',
            angle: 'Leva del messaggio',
            domain: 'Sito di arrivo',
            share: 'Quota',
            topOffer: 'Offerta principale',
            topAngle: 'Leva principale',
            adsWithReach: 'Annunci con dati',
            reach: 'Copertura',
            topCountry: 'Paese principale',
            topAge: 'Fascia di età principale',
            femaleShare: 'Donne',
            maleShare: 'Uomini',
            country: 'Paese',
            age: 'Età',
            female: 'Donne',
            male: 'Uomini',
            unknown: 'Non indicato',
            total: 'Totale',
            label: 'Gruppo',
            matched: 'Trovato',
        },
        modules: {
            advertisers: {
                title: 'Confronto fra inserzionisti',
                headline: {
                    advertiserCount: 'Inserzionisti',
                    adsAnalyzed: 'Annunci analizzati',
                    activeAds: 'In corso ora',
                    newAdsLast30: "Nuovi nell'ultimo mese",
                },
                aggregates: { formats: 'Annunci per formato', platforms: 'Annunci per piattaforma' },
                tables: { table: 'Inserzionisti a confronto' },
            },
            longevity: {
                title: 'Annunci in corso da più tempo',
                headline: {
                    activeAds: 'Annunci in corso',
                    longestDays: 'Durata massima, giorni',
                    over90Share: 'In corso da oltre un trimestre',
                },
                aggregates: {},
                tables: { ads: 'Annunci dal più longevo', byAdvertiser: 'Per inserzionista' },
            },
            calendar: {
                title: 'Calendario dei lanci',
                headline: {
                    startedLast30: "Avviati nell'ultimo mese",
                    startedLast90: "Avviati nell'ultimo trimestre",
                    busiestPeriodCount: 'Avvii nel periodo più intenso',
                },
                aggregates: {},
                tables: {
                    periods: 'Annunci avviati per periodo',
                    launches: 'Lanci per inserzionista e periodo',
                    byAdvertiser: 'Attività recente per inserzionista',
                },
            },
            messaging: {
                title: 'Offerte e messaggi',
                headline: {
                    offerShare: "Annunci con un'offerta",
                    discountShare: 'Con uno sconto',
                    priceShownShare: 'Con il prezzo in vista',
                    domainCount: 'Siti di arrivo',
                },
                aggregates: { offerCounts: 'Annunci per offerta', ctaCounts: "Annunci per invito all'azione" },
                tables: {
                    offers: 'Offerte più usate',
                    angles: 'Leve del messaggio',
                    ctas: "Inviti all'azione",
                    domains: 'Siti di arrivo',
                    byAdvertiser: 'Messaggio principale per inserzionista',
                    examples: 'Esempi di annunci',
                },
            },
            audience: {
                title: 'Pubblico in UE e Regno Unito',
                headline: {
                    totalReach: 'Copertura, somma degli annunci',
                    countryCount: 'Paesi',
                    femaleShare: 'Donne',
                    topAgeShare: 'Fascia di età più ampia',
                },
                aggregates: { genders: 'Copertura per genere' },
                tables: { byAdvertiser: 'Per inserzionista', countries: 'Per paese', ages: 'Per età e genere' },
            },
            explore: {
                title: 'Annunci cercati',
                headline: {
                    matchedAds: 'Annunci trovati',
                    matchedShare: 'Quota sul totale',
                    matchedAdvertisers: 'Inserzionisti',
                    medianDays: 'Giorni mediani di attività',
                },
                aggregates: { byGroup: 'Annunci per gruppo' },
                tables: { groups: 'Gruppi', ads: 'Elenco degli annunci' },
            },
        },
    },
};
