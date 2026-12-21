import type { LayoutOrigin, UserNote } from '../compose/types.js';

/** Data of the run shown in the page header (data-model.md RunMetadata). */
export interface RunMetadata {
    source: { kind: 'search'; terms: string[]; location: string } | { kind: 'dataset'; datasetId: string };
    placeCount: number;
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
    maps: { statementId: string; dataKey: string }[];
}

export type EmbeddedData = Record<string, unknown>;

export const BASEMAP_NEUTRAL_REASONS = [
    'no-map',
    'disabled',
    'no-points',
    'area-too-large',
    'too-heavy',
    'provider-error',
] as const;
export type BasemapNeutralReason = (typeof BASEMAP_NEUTRAL_REASONS)[number];

/** Reasons that the reader is told about (spec 014 data-model.md Basemap). */
export const BASEMAP_NOTED_REASONS: ReadonlySet<BasemapNeutralReason> = new Set(['provider-error', 'too-heavy']);

/** Spec 014 data-model.md Basemap. `tiles` = a real street map (name kept for the telemetry record v1). */
export type Basemap =
    | {
          kind: 'tiles';
          /** Zoom of the frame (9–16). */
          zoom: number;
          /** Global pixel of the top-left corner of the frame at `zoom`. */
          origin: { x: number; y: number };
          width: number;
          height: number;
          /** The drawing, `data:image/svg+xml;base64,...`. */
          image: string;
      }
    | { kind: 'neutral'; reason: BasemapNeutralReason };

/** Spec 014 data-model.md MapConfig. */
export interface MapConfig {
    enabled: boolean;
}

/** Spec 014 contracts/basemap.md MapDeps. */
export interface MapDeps {
    config: MapConfig;
    /** The only network access of the map: TileJSON and tiles. */
    fetch(url: string, signal: AbortSignal): Promise<Uint8Array>;
    /** Tests only: shorter download limits, smaller drawing cap. */
    limits?: { perRequestMs: number; totalMs: number };
    maxSvgBytes?: number;
}

/** data-model.md RenderedReport. */
export interface RenderedReport {
    html: string;
    bytes: number;
    layoutOrigin: LayoutOrigin | 'render-fallback';
    locale: ReportLocale;
    basemap: { kind: 'tiles' | 'neutral'; reason?: BasemapNeutralReason };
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
    header: { title: string; source: string; places: string; generated: string };
    notes: PageNote[];
    filters: PageFilters[];
    basemap: Basemap | null;
}
