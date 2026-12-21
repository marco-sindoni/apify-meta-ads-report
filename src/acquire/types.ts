/** Types of the acquisition phase (spec 002, data-model.md). */

export interface SearchRequest {
    mode: 'search';
    /** Cleaned, non-empty, without duplicates. */
    searchTerms: string[];
    location: string;
    maxPlaces: number;
    /** Maximum cost of the scraper run in USD, from the customer's spending limit (spec 010 FR-006); absent = none. */
    maxTotalChargeUsd?: number;
}

export interface DatasetRequest {
    mode: 'dataset';
    datasetId: string;
    maxPlaces: number;
    /** True when search terms were given too and were ignored (FR-001). */
    ignoredSearch: boolean;
}

export type AcquisitionRequest = SearchRequest | DatasetRequest;

/** Input object of the Google Maps Scraper (research R1, contracts/acquire.md). */
// A type alias, not an interface, so it is assignable to the SDK's `Dictionary` input type.
export type ScraperInput = {
    searchStringsArray: string[];
    locationQuery: string;
    language: string;
    maxCrawledPlacesPerSearch: number;
    skipClosedPlaces: false;
    scrapePlaceDetailPage: false;
    maxReviews: 0;
    maxImages: 0;
    maxQuestions: 0;
    scrapeReviewsPersonalData: false;
    scrapeContacts: false;
    scrapeDirectories: false;
    includeWebResults: false;
    scrapeTableReservationProvider: false;
    scrapeOrderOnline: false;
    scrapeImageAuthors: false;
    enableCompetitorAnalysis: false;
    maximumLeadsEnrichmentRecords: 0;
};

/** Where the rows come from (FR-016). Contains user and scraped text: escape it when rendering. */
export interface DataProvenance {
    mode: 'search' | 'dataset';
    searchTerms?: string[];
    location?: string;
    language?: string;
    maxPlaces: number;
    scraperRunId?: string;
    datasetId: string;
    rowsReceived: number;
    /** ISO 8601 timestamp. */
    acquiredAt: string;
}

export type AcquisitionFailureReason =
    | 'insufficient-time'
    | 'scraper-start-failed'
    | 'scraper-failed'
    | 'no-results'
    | 'dataset-not-found'
    | 'dataset-empty';

export interface AcquiredResult {
    status: 'acquired';
    /** Rows in dataset order, unchanged, at most the cap of the mode. */
    rows: unknown[];
    provenance: DataProvenance;
}

export interface AcquisitionFailure {
    status: 'failed';
    reason: AcquisitionFailureReason;
    /** English, says what happened and what to do. */
    message: string;
    details: Record<string, unknown>;
}

export type AcquisitionResult = AcquiredResult | AcquisitionFailure;
