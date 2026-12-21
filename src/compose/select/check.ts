import type { ModuleId, QualityReport } from '../../data/types.js';
import type { Catalog } from '../../modules/catalog.js';
import { createResultStore } from '../../modules/store.js';
import type { RefusalCode } from '../../modules/types.js';
import { describeParams } from '../../modules/describe.js';
import { COMPOSE_CONFIG } from '../config.js';
import type { PlannedRun } from '../types.js';
import { ModuleChoiceSchema, SelectionSchema } from './schema.js';

export type SelectionErrorCode =
    'format' | 'no-runs' | 'too-many-runs' | 'duplicate-run-id' | 'category-not-found' | RefusalCode;

export interface SelectionError {
    code: SelectionErrorCode;
    /** English, says what is allowed. */
    message: string;
    module?: string;
    /** For category-not-found: the category as written by the composer. */
    category?: string;
}

export interface CheckedSelection {
    runs: PlannedRun[];
    language: string;
    uncovered: { part: string; reason: string }[];
}

export type SelectionCheck = { ok: true; selection: CheckedSelection } | { ok: false; errors: SelectionError[] };

/** Step 1 of the choice (spec 011): modules and the part of the question each one covers. */
export interface CheckedChoice {
    runs: { module: ModuleId; part: string }[];
    language: string;
    uncovered: { part: string; reason: string }[];
}

export type ChoiceCheck = { ok: true; choice: CheckedChoice } | { ok: false; errors: SelectionError[] };

export type RunParamsCheck = { ok: true; params: Record<string, unknown> } | { ok: false; errors: SelectionError[] };

export interface SelectionContext {
    catalog: Catalog;
    quality: QualityReport;
    /** Lower-cased category → spelling in the data (every category of the dataset). */
    categories: ReadonlyMap<string, { name: string }>;
}

/** Settings holding category names, checked against the category list. */
const CATEGORY_SETTINGS = ['categories', 'excludeCategories'] as const;

/** Parses the answer as JSON, tolerating a fenced block around it. */
function parseJson(content: string): unknown {
    const trimmed = content.trim();
    const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/.exec(trimmed);
    return JSON.parse(fenced?.[1] ?? trimmed);
}

/**
 * Models may answer a setting with null, an empty text or an empty list for "default" (009 real runs): these
 * are removed, and so are objects left empty, before validation.
 */
function strip(value: unknown): unknown {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
        if (v === null || v === '' || (Array.isArray(v) && v.length === 0)) continue;
        const s = strip(v);
        if (s && typeof s === 'object' && !Array.isArray(s) && Object.keys(s).length === 0) continue;
        out[k] = s;
    }
    return out;
}

/** The same cleaning for every run of a whole answer (`as` and `params`). */
function withoutNulls(raw: unknown): unknown {
    if (!raw || typeof raw !== 'object' || !Array.isArray((raw as { runs?: unknown }).runs)) return raw;
    const runs = (raw as { runs: unknown[] }).runs.map((run) => {
        if (!run || typeof run !== 'object') return run;
        const { as, params, ...rest } = run as Record<string, unknown>;
        return { ...rest, ...(as === null || as === undefined ? {} : { as }), params: strip(params) };
    });
    return { ...raw, runs };
}

/** The settings of the run's own module only (defence: a model may add keys of other modules). */
function ownSettings(catalog: Catalog, module: string, params: Record<string, unknown>): Record<string, unknown> {
    if (!(catalog.moduleIds() as readonly string[]).includes(module)) return { ...params };
    const own = new Set(Object.keys(describeParams(catalog.declaration(module as ModuleId).paramsSchema)));
    return Object.fromEntries(Object.entries(params).filter(([k]) => own.has(k)));
}

const NOT_JSON: SelectionError = {
    code: 'format',
    message: 'The answer is not valid JSON: answer with the JSON object only.',
};

function formatError(issues: { path: PropertyKey[]; message: string }[], shape: string): SelectionError {
    const text = issues.map((i) => `${i.path.map(String).join('.') || 'answer'}: ${i.message}`).join('; ');
    return { code: 'format', message: `The answer does not match the format ${shape}: ${text}.` };
}

/** Errors of the chosen modules: number of runs, known module, available on this dataset. */
function moduleErrors(
    runs: readonly { module: string }[],
    uncovered: readonly unknown[],
    ctx: SelectionContext,
): SelectionError[] {
    const errors: SelectionError[] = [];
    if (runs.length === 0 && uncovered.length === 0) {
        errors.push({
            code: 'no-runs',
            message:
                'Choose at least one module, or list in "uncovered" the parts of the question the catalog cannot answer.',
        });
    }
    if (runs.length > COMPOSE_CONFIG.MAX_RUNS) {
        errors.push({
            code: 'too-many-runs',
            message: `At most ${COMPOSE_CONFIG.MAX_RUNS} runs are allowed; this answer has ${runs.length}. Keep the most relevant ones.`,
        });
    }
    // The catalog's own refusals (same wording as before 011); with no settings only the module is checked.
    for (const run of runs.slice(0, COMPOSE_CONFIG.MAX_RUNS)) {
        const refusal = ctx.catalog.check({ module: run.module, params: {} }, ctx.quality, createResultStore());
        if (refusal && (refusal.code === 'unknown-module' || refusal.code === 'module-unavailable')) {
            errors.push({ code: refusal.code, module: run.module, message: refusal.message });
        }
    }
    return errors;
}

/** Step 1 (spec 011, contracts/select.md): format, number of runs, known and available modules. */
export function checkChoice(content: string, ctx: SelectionContext): ChoiceCheck {
    let raw: unknown;
    try {
        raw = parseJson(content);
    } catch {
        return { ok: false, errors: [NOT_JSON] };
    }
    const parsed = ModuleChoiceSchema.safeParse(raw);
    if (!parsed.success) {
        return {
            ok: false,
            errors: [
                formatError(
                    parsed.error.issues,
                    '{ runs: [{ module, part }], language, uncovered: [{ part, reason }] }',
                ),
            ],
        };
    }
    const { runs, language, uncovered } = parsed.data;
    const errors = moduleErrors(runs, uncovered, ctx);
    if (errors.length > 0) return { ok: false, errors };
    return {
        ok: true,
        choice: { runs: runs.map((r) => ({ module: r.module as ModuleId, part: r.part })), language, uncovered },
    };
}

/**
 * Settings of one run (spec 011, step 2): own keys only, empty values removed, categories present in the data
 * (rewritten with their spelling), then the catalog's own check (003, FR-006). All errors are collected.
 */
export function checkParams(module: ModuleId, rawParams: unknown, ctx: SelectionContext): RunParamsCheck {
    const cleaned = strip(rawParams);
    if (!cleaned || typeof cleaned !== 'object' || Array.isArray(cleaned)) {
        return { ok: false, errors: [{ code: 'format', module, message: 'The settings must be a JSON object.' }] };
    }
    const params = ownSettings(ctx.catalog, module, cleaned as Record<string, unknown>);
    const errors: SelectionError[] = [];
    // Category settings take only categories of the data, rewritten with their spelling (explore: excludeCategories).
    for (const setting of CATEGORY_SETTINGS) {
        const values = params[setting];
        if (!Array.isArray(values)) continue;
        const rewritten: string[] = [];
        for (const value of values) {
            const found = typeof value === 'string' ? ctx.categories.get(value.trim().toLowerCase()) : undefined;
            if (found) rewritten.push(found.name);
            else {
                errors.push({
                    code: 'category-not-found',
                    module,
                    category: String(value),
                    message: `Category ${JSON.stringify(value)} is not in the data: use only categories from the "categories" list, or none.`,
                });
            }
        }
        params[setting] = rewritten;
    }
    const refusal = ctx.catalog.check({ module, params }, ctx.quality, createResultStore());
    if (refusal) errors.push({ code: refusal.code, module, message: refusal.message });
    return errors.length > 0 ? { ok: false, errors } : { ok: true, params };
}

/** Step 2 answer of one run: the settings object of its module. */
export function checkRunParams(module: ModuleId, content: string, ctx: SelectionContext): RunParamsCheck {
    let raw: unknown;
    try {
        raw = parseJson(content);
    } catch {
        return { ok: false, errors: [{ ...NOT_JSON, module }] };
    }
    return checkParams(module, raw, ctx);
}

/**
 * Run names: a second run of a module without a name gets the first free one ("explore2"; the 009 real runs
 * showed that names written by the model collide).
 */
export function assembleRuns(runs: readonly { module: ModuleId; params: Record<string, unknown>; as?: string }[]): {
    runs: PlannedRun[];
    errors: SelectionError[];
} {
    const planned: PlannedRun[] = [];
    const errors: SelectionError[] = [];
    const names = new Set<string>();
    for (const run of runs) {
        let as = run.as;
        if (as === undefined && names.has(run.module)) {
            for (let n = 2; as === undefined; n++) if (!names.has(`${run.module}${n}`)) as = `${run.module}${n}`;
        }
        const runId = as ?? run.module;
        if (names.has(runId)) {
            errors.push({
                code: 'duplicate-run-id',
                module: run.module,
                message: `Two runs are named "${runId}": give each run of the same module a distinct "as" (e.g. "${run.module}2").`,
            });
            continue;
        }
        names.add(runId);
        planned.push({ module: run.module, params: run.params, ...(as ? { as } : {}), source: 'llm' });
    }
    return { runs: planned, errors };
}

/**
 * Checks a whole answer in the one-step shape `{ runs: [{ module, params, as? }], language, uncovered }`: the
 * same checks as the two steps together (modules, then settings, then run names). Used by the evaluation
 * script and the tests of the settings checks.
 */
export function checkSelection(content: string, ctx: SelectionContext): SelectionCheck {
    let raw: unknown;
    try {
        raw = parseJson(content);
    } catch {
        return { ok: false, errors: [NOT_JSON] };
    }
    const parsed = SelectionSchema.safeParse(withoutNulls(raw));
    if (!parsed.success) {
        return {
            ok: false,
            errors: [
                formatError(
                    parsed.error.issues,
                    '{ runs: [{ module, params, as? }], language, uncovered: [{ part, reason }] }',
                ),
            ],
        };
    }
    const { runs, language, uncovered } = parsed.data;
    const errors = moduleErrors(runs, uncovered, ctx);
    const valid: { module: ModuleId; params: Record<string, unknown>; as?: string }[] = [];
    for (const run of runs.slice(0, COMPOSE_CONFIG.MAX_RUNS)) {
        if (
            errors.some(
                (e) => e.module === run.module && (e.code === 'unknown-module' || e.code === 'module-unavailable'),
            )
        )
            continue;
        const checked = checkParams(run.module as ModuleId, run.params, ctx);
        if (!checked.ok) {
            errors.push(...checked.errors);
            continue;
        }
        if (run.as !== undefined) {
            const refusal = ctx.catalog.check(
                { module: run.module, params: checked.params, as: run.as },
                ctx.quality,
                createResultStore(),
            );
            if (refusal) {
                errors.push({ code: refusal.code, module: run.module, message: refusal.message });
                continue;
            }
        }
        valid.push({ module: run.module as ModuleId, params: checked.params, ...(run.as ? { as: run.as } : {}) });
    }
    const assembled = assembleRuns(valid);
    errors.push(...assembled.errors);
    if (errors.length > 0) return { ok: false, errors };
    return { ok: true, selection: { runs: assembled.runs, language, uncovered } };
}
