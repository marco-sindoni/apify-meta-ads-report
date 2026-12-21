/** Types of the acquisition phase (spec 002, data-model.md). */

/** What the scraper searches (spec 001 FR-001). */
export type AdSources =
    | { kind: 'advertisers'; urls: string[] }
    | { kind: 'keyword'; keyword: string; country: string };

export interface SearchRequest {
    mode: 'search';
    sources: AdSources;
    /** Ads per source URL (advertisers) or in total (keyword). */
    perSource: number;
    /** Total ads analyzed at most: perSource × number of source URLs. */
    maxAds: number;
    activeStatus: 'active' | 'all';
    /** Maximum cost of the scraper run in USD, from the customer's spending limit; absent = none. */
    maxTotalChargeUsd?: number;
}

export interface DatasetRequest {
    mode: 'dataset';
    datasetId: string;
    maxAds: number;
    /** True when advertisers or a keyword were given too and were ignored (FR-001). */
    ignoredSearch: boolean;
}

export type AcquisitionRequest = SearchRequest | DatasetRequest;

/** Input object of curious_coder/facebook-ads-library-scraper (plan R1). A type alias, assignable to `Dictionary`. */
export type ScraperInput = {
    urls: { url: string }[];
    limitPerSource: number;
    count: number;
    scrapeAdDetails: true;
    'scrapePageAds.activeStatus': 'active' | 'all';
    'scrapePageAds.countryCode': string;
    'scrapePageAds.sortBy': 'impressions_desc';
};

/** Where the rows come from. Contains user and scraped text: escape it when rendering. */
export interface DataProvenance {
    mode: 'search' | 'dataset';
    /** Advertiser URLs searched (search mode, advertisers). */
    advertisers?: string[];
    keyword?: string;
    country?: string;
    activeStatus?: 'active' | 'all';
    maxAds: number;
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
