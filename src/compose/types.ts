import type { ModuleId } from '../data/types.js';
import type { ResultStore } from '../modules/store.js';
import type { LlmErrorKind, LlmStep } from './llm/types.js';

/** A run accepted for execution (data-model.md PlannedRun). */
export interface PlannedRun {
    module: ModuleId;
    params: unknown;
    as?: string;
    source: 'llm' | 'default';
}

/** Codes of layout validation errors (data-model.md LayoutError.code). */
export const LAYOUT_ERROR_CODES = [
    'truncated',
    'parse-error',
    'unresolved-reference',
    'missing-root',
    'forbidden-expression',
    'invalid-query',
    'unknown-data-key',
    'unknown-placeholder',
    'non-numeric-placeholder',
    'digits-in-text',
    'too-large',
    // spec 005
    'unknown-field',
    'invalid-map',
    // spec 008
    'invalid-chart',
    // spec 012
    'wrong-language',
] as const;
export type LayoutErrorCode = (typeof LAYOUT_ERROR_CODES)[number];

/** Kind of a forbidden expression (spec 012, data-model.md ExpressionKind): closed vocabulary, no generated text. */
export type ExpressionKind =
    | `operator:${string}`
    | 'ternary'
    | `function:${string}`
    | 'variable'
    | 'index'
    | 'number'
    | 'member-of-non-query'
    | 'reference'
    | 'mutation'
    | 'query-defaults'
    | 'query-refresh';

/** Repairs of a layout program by code (spec 012, data-model.md RepairKind). */
export const REPAIR_KINDS = [
    'outside-text',
    'digits-to-placeholder',
    'text-dropped',
    'standard-title',
    'query-defaults',
    'data-key-reference',
    'inline-query',
] as const;
export type RepairKind = (typeof REPAIR_KINDS)[number];

export interface LayoutError {
    code: LayoutErrorCode;
    statementId?: string;
    /** Kind of a `forbidden-expression` (spec 012). */
    kind?: ExpressionKind;
    /** English, says what is allowed. */
    message: string;
}

export type LayoutValidation =
    { ok: true; program: string; dataKeys: string[]; placeholders: string[] } | { ok: false; errors: LayoutError[] };

export type LlmCallOutcome = 'accepted' | 'rejected' | 'error' | 'skipped-too-large';

/** One LLM call as logged (data-model.md LlmCall). No question, no scraped text. */
export interface LlmCall {
    step: LlmStep;
    /** Module of a `params` call (spec 011). */
    module?: string;
    attempt: 1 | 2;
    model: string;
    inputTokens: number;
    outputTokens: number;
    cost: number;
    costEstimated: boolean;
    durationMs: number;
    outcome: LlmCallOutcome;
    errorKind?: LlmErrorKind;
    /** Provider diagnostics, when given (spec 006, first real runs). */
    finishReason?: string;
    reasoningTokens?: number;
    /** Status and provider message of the primary model when the fallback answered (009 real runs). */
    primaryError?: string;
}

export interface LlmUsage {
    calls: LlmCall[];
    totalInputTokens: number;
    totalOutputTokens: number;
    totalCost: number;
    costEstimated: boolean;
}

/** Codes of the notes for the user (data-model.md UserNote.code, research R13). */
export const USER_NOTE_CODES = [
    'no-module-available',
    'question-not-covered',
    'category-not-found',
    'module-unavailable',
    'selection-fallback',
    'layout-fallback',
    'llm-unavailable',
    'input-too-large',
    // spec 005
    'render-fallback',
    'map-basemap-unavailable',
    // spec 009, real runs
    'question-number-unused',
    // spec 011
    'run-params-invalid',
    'run-params-default',
    // spec 010
    'spending-limit-reduced',
] as const;
export type UserNoteCode = (typeof USER_NOTE_CODES)[number];

/** Text written by the LLM, kept apart from code-generated text. */
export interface GeneratedText {
    generated: string;
}

export interface UserNote {
    code: UserNoteCode;
    message: string;
    details?: GeneratedText[];
    /** The analysis the note is about (spec 011): the page names it with its title in the report language. */
    module?: ModuleId;
}

export type SelectionOrigin = 'none' | 'default' | 'llm' | 'llm-corrected' | 'fallback';
export type LayoutOrigin =
    'none' | 'llm' | 'llm-repaired' | 'llm-corrected' | 'llm-corrected-repaired' | 'llm-partial' | 'fallback';

/** Repairs and partial fallback of the layout (spec 012), for the summary. */
export interface LayoutRepairs {
    kinds: RepairKind[];
    droppedStatements: number;
}

export interface ExecutedRun {
    runId: string;
    module: ModuleId;
    params: Record<string, unknown>;
    source: 'llm' | 'default';
}

/** Result of the composition (data-model.md Composition). */
export interface Composition {
    language: string;
    runs: ExecutedRun[];
    refusedRuns: { module: string; code: string; message: string }[];
    store: ResultStore;
    layout?: { program: string; dataKeys: string[]; placeholders: string[] };
    origin: { selection: SelectionOrigin; layout: LayoutOrigin };
    /** Present only when the layout was repaired or partly dropped (spec 012). */
    layoutRepairs?: LayoutRepairs;
    /** Rejected layout answers, only with the operator diagnostics on (spec 012). Never logged. */
    rejectedLayouts?: { attempt: 1 | 2; program: string; errors: LayoutError[] }[];
    notes: UserNote[];
    usage: LlmUsage;
    /** Parts of the question no module covers, quoted from the question (no LLM reasons). Telemetry (spec 013). */
    uncoveredParts?: string[];
    /** Error codes of each rejected layout attempt. Telemetry (spec 013). */
    layoutRejections?: { attempt: 1 | 2; codes: LayoutErrorCode[] }[];
}
