import type { LayoutOrigin, UserNote } from '../compose/types.js';

/** Data of the run shown in the page header (data-model.md RunMetadata). */
export interface RunMetadata {
    source:
        | { kind: 'advertisers'; names: string[] }
        | { kind: 'keyword'; keyword: string; country: string }
        | { kind: 'dataset'; datasetId: string };
    adCount: number;
    /** ISO date-time of the run: the only source of time, so rendering stays deterministic. */
    generatedAt: string;
}

export type TextsLanguage = 'it' | 'en';

/** data-model.md ReportLocale. */
export interface ReportLocale {
    language: string;
    numberLocale: string;
    texts: TextsLanguage;
}

/** data-model.md PreparedProgram. */
export interface PreparedProgram {
    program: string;
    dataKeys: string[];
    missingPlaceholders: string[];
    prunedStatements: string[];
}

export type EmbeddedData = Record<string, unknown>;

/** data-model.md RenderedReport. */
export interface RenderedReport {
    html: string;
    bytes: number;
    layoutOrigin: LayoutOrigin | 'render-fallback';
    locale: ReportLocale;
    notes: UserNote[];
    warnings: string[];
}

/** The notes as shown in the page: message in the report language, generated text apart (FR-018). */
export interface PageNote {
    code: string;
    message: string;
    generated: string[];
}

/** Settings of one executed analysis, in the report language (009 real runs). */
export interface PageFilters {
    title: string;
    items: { label: string; value: string }[];
}

/** Content of the `report-config` block read by the page. */
export interface PageConfig {
    language: string;
    numberLocale: string;
    texts: Record<string, string>;
    header: { title: string; source: string; ads: string; generated: string };
    notes: PageNote[];
    filters: PageFilters[];
}
