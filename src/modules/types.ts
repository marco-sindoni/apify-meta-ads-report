import type { z } from 'zod';
import type { Ad, CoverageField, DatasetProfile, ModuleId } from '../data/types.js';

/** Text scraped from the web, marked so the composer can never mistake it for instructions (principle III). */
export interface UntrustedText {
    untrusted: string;
}

/** A code-generated note about a module result (closed list of codes per module). */
export interface Note {
    code: string;
    /** English message (summary, logs); the page translates it by code with `values` (008 review). */
    message: string;
    /** Numbers and codes of the message, for the translated page text. */
    values?: Record<string, number | string>;
}

/** One row of an aggregate; `label` is UntrustedText when it comes from scraped data. */
export interface AggregateRow {
    key: string;
    label: string | UntrustedText;
    count: number;
}

/** Result shared by every module (data-model.md ModuleResult). */
export interface ModuleResult {
    /** Full tables for the report, served by reference (A1.4). */
    tables: Record<string, readonly unknown[]>;
    /** Top-K rows for the composer; scraped text is UntrustedText. */
    selection: readonly unknown[];
    aggregates: Record<string, readonly AggregateRow[]>;
    /** Named numbers for the placeholders of generated text (A1.5). */
    metrics: Record<string, number>;
    notes: readonly Note[];
}

/** How complete the collected data may be (spec 007, research R9). */
export interface CollectionInfo {
    /** Ads dropped by the limit after validation. */
    truncatedByLimit: number;
    /** Search mode only: the scraper returned the requested number of ads, so advertisers may have more. */
    searchLimitReached: boolean;
}

export const COMPLETE_COLLECTION: CollectionInfo = Object.freeze({ truncatedByLimit: 0, searchLimitReached: false });

export interface ModuleContext {
    profile: DatasetProfile;
    /** Absent means complete (tests that call a module directly). */
    collection?: CollectionInfo;
    /** Moment the ads were collected (ISO 8601); absent = the latest start date of the ads. */
    collectedAt?: string;
}

/** How a number is shown in the report (spec 005, research R3). */
/**
 * `weekday` (0 = Monday … 6 = Sunday), `hour` (0–30, past 24 = next day) and `weekband` (an encoded time band,
 * see `encodeWeekband`) are shown as day and hour names in the report language (spec 008, research R6).
 */
export const NUMBER_FORMATS = [
    'count',
    'rating',
    'score',
    'percent',
    'decimal',
    'coordinate',
    'weekday',
    'hour',
    'weekband',
] as const;
export type NumberFormat = (typeof NUMBER_FORMATS)[number];

export interface ColumnDeclaration {
    name: string;
    description: string;
    /** Numeric columns only; a column without format is shown as text. */
    format?: NumberFormat;
}

export interface TableDeclaration {
    name: string;
    description: string;
    columns: readonly ColumnDeclaration[];
    /** Columns copied into the run summary's top rows (spec 006); a subset of `columns`. */
    summaryColumns?: readonly string[];
    /** Column holding the place id: the table has one row per ad and goes into ads.json (spec 006). */
    adKey?: string;
    /** Columns copied into ads.json for each ad, with `adKey` (spec 006); a subset of `columns`. */
    adColumns?: readonly string[];
    /** Numeric column coloring the ZoneMap of the fallback layout (spec 007); needs the bounds columns. */
    zoneValue?: string;
    /** Numeric column coloring the WeekGrid of the fallback layout (spec 008); needs `day` and `hour`. */
    weekValue?: string;
    /** Only for places.json (spec 007): not described to the composer, not readable by layouts. */
    internal?: boolean;
    /** May be empty by design (spec 009): the fallback layout leaves it out when it has no rows. */
    emptyByDesign?: boolean;
}

/** Columns a table needs to be drawn on a WeekGrid (spec 008). */
export const WEEK_GRID_COLUMNS = ['day', 'hour'] as const;

/** Columns a table needs to be drawn as zones on a ZoneMap (spec 007). */
export const ZONE_BOUNDS_COLUMNS = ['south', 'west', 'north', 'east'] as const;

export interface MetricDeclaration {
    name: string;
    description: string;
    /** Defaults to `decimal`. */
    format?: NumberFormat;
}

export interface HeadlineMetric {
    metric: string;
    label: string;
}

interface ModuleMeta {
    id: ModuleId;
    title: string;
    description: string;
    questions: readonly string[];
    /** Dataset fields the module depends on (descriptive: availability comes from spec 001). */
    requires: readonly CoverageField[];
    tables: readonly TableDeclaration[];
    aggregates: readonly string[];
    metrics: readonly MetricDeclaration[];
    /** Up to four metrics shown first, with short labels without digits (spec 004, research R9). */
    headline?: readonly HeadlineMetric[];
    resultSchema: z.ZodType<ModuleResult>;
    /** False keeps the module out of the report without a question (spec 009); default true. */
    inDefaultReport?: boolean;
}

/** A module as written: typed params (data-model.md ModuleDefinition). */
export interface ModuleDefinition<P> extends ModuleMeta {
    /** Strict schema with defaults: `{}` must be valid. */
    paramsSchema: z.ZodType<P>;
    /** Pure and synchronous: no network, no LLM, no charging. */
    run(places: readonly Ad[], params: P, ctx: ModuleContext): ModuleResult;
}

/** A module as registered in the catalog: params type erased, checked by `paramsSchema` before `run`. */
export interface RegisteredModule extends ModuleMeta {
    paramsSchema: z.ZodType;
    run(places: readonly Ad[], params: unknown, ctx: ModuleContext): ModuleResult;
}

export function defineModule<P>(definition: ModuleDefinition<P>): RegisteredModule {
    return { ...definition, run: (places, params, ctx) => definition.run(places, params as P, ctx) };
}

/** A request to run a module (data-model.md RunRequest). */
export interface RunRequest {
    module: string;
    params?: unknown;
    /** Run name; defaults to the module id, required from the second run of the same module. */
    as?: string;
}

export const RUN_ID_PATTERN = /^[a-z][A-Za-z0-9]{0,31}$/;

export type RefusalCode =
    'unknown-module' | 'module-unavailable' | 'invalid-params' | 'duplicate-run-id' | 'invalid-run-id';

export interface RunRefusal {
    status: 'refused';
    code: RefusalCode;
    /** English, says what is allowed. */
    message: string;
}
