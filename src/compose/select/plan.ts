import { foreignLanguage } from '../layout/text-language.js';
import type { ModuleId, Place, QualityReport } from '../../data/types.js';
import type { Catalog } from '../../modules/catalog.js';
import { createResultStore, type ResultStore } from '../../modules/store.js';
import type { CollectionInfo } from '../../modules/types.js';
import type { CallBudget, CallLogger } from '../budget.js';
import { buildCategoryList, countCategories } from '../categories.js';
import { COMPOSE_CONFIG } from '../config.js';
import { correctionMessages } from '../correction.js';
import { note } from '../notes.js';
import type { ExecutedRun, PlannedRun, SelectionOrigin, UserNote } from '../types.js';
import type { LlmMessage } from '../llm/types.js';
import { assembleRuns, checkChoice, checkRunParams, type SelectionError } from './check.js';
import { unusedNumbers } from './numbers.js';
import { choiceMessages, paramsMessages } from './prompt.js';
import { moduleChoiceJsonSchema, moduleParamsJsonSchema } from './schema.js';

export interface PlanInput {
    question?: string;
    places: readonly Place[];
    quality: QualityReport;
    catalog: Catalog;
    budget: CallBudget;
    /** How complete the data may be, for the modules (spec 007). */
    collection?: CollectionInfo;
    logger?: CallLogger;
}

/**
 * Log line of a refused answer: step, error codes and, for refusals of module settings, the module and our own
 * message (closed vocabulary). Never the answer itself, nor categories written by the composer (added after the
 * 009 real runs, where a refused choice lost a filter on correction). `run` is the index of the run (step 2).
 */
export function logSelectionRejected(
    logger: CallLogger | undefined,
    attempt: 1 | 2,
    errors: readonly SelectionError[],
    where: { step: 'select' | 'params'; run?: number } = { step: 'select' },
) {
    logger?.info('Selection rejected', {
        step: where.step,
        ...(where.run !== undefined ? { run: where.run } : {}),
        attempt,
        errors: [...new Set(errors.map((e) => e.code))],
        details: errors
            .filter((e) => e.module !== undefined && e.code !== 'category-not-found')
            .map((e) => `${e.module}: ${e.message.slice(0, 200)}`),
    });
}

export interface PlanResult {
    store: ResultStore;
    runs: ExecutedRun[];
    refusedRuns: { module: string; code: string; message: string }[];
    language: string;
    origin: SelectionOrigin;
    notes: UserNote[];
    /** Parts of the question no module covers, as quoted by the LLM (no reasons): telemetry only (spec 013). */
    uncoveredParts: string[];
}

const DEFAULT_LANGUAGE = 'en';
/** Report languages (Marco, 2026-12-19): Italian or English; every other question language gets an English report. */
const REPORT_LANGUAGES = new Set(['it', 'en']);
export function reportLanguageOf(questionLanguage: string): string {
    const primary = questionLanguage.trim().toLowerCase().split(/[-_]/)[0] ?? '';
    return REPORT_LANGUAGES.has(primary) ? primary : DEFAULT_LANGUAGE;
}

/** Available modules of the report without a question (FR-009); explore stays out (spec 009, FR-016). */
function defaultModules(catalog: Catalog, quality: QualityReport) {
    return catalog
        .moduleIds()
        .filter((id) => quality.modules[id]?.available && catalog.declaration(id).inDefaultReport !== false);
}

/** Every available default module with its default settings (FR-009). */
function defaultRuns(catalog: Catalog, quality: QualityReport): PlannedRun[] {
    return defaultModules(catalog, quality).map((module) => ({ module, params: {}, source: 'default' as const }));
}

/** Notes explaining why the question could not be used as asked. */
function notesFromErrors(errors: SelectionError[], quality: QualityReport): UserNote[] {
    const notes: UserNote[] = [note('selection-fallback')];
    const categories = [...new Set(errors.filter((e) => e.code === 'category-not-found').map((e) => e.category))];
    if (categories.length > 0) notes.push(note('category-not-found', undefined, categories.map(String)));
    for (const e of errors.filter((x) => x.code === 'module-unavailable')) {
        const reason = quality.modules[e.module as ModuleId]?.reason;
        notes.push(note('module-unavailable', reason));
    }
    return notes;
}

/** Numbers of the question used by no setting and not named in an uncovered part. */
function numbersLeftOut(
    question: string,
    runs: readonly Pick<PlannedRun, 'params'>[],
    uncoveredParts: readonly { part: string }[],
): string[] {
    const uncovered = uncoveredParts.map((u) => u.part).join(' ');
    return unusedNumbers(question, runs).filter((n) => !uncovered.includes(n));
}

const numbersMessage = (missing: readonly string[]) =>
    `The question mentions ${missing.map((n) => JSON.stringify(n)).join(', ')} but no setting uses ` +
    `${missing.length > 1 ? 'them' : 'it'}: express each with a setting of the catalog (e.g. a threshold; ` +
    'decimals are allowed), or leave it if it belongs to another run.';

/** Outcome of step 2 for one run (data-model.md RunParamsRequest). */
type RunOutcome =
    | {
          status: 'ok';
          params: Record<string, unknown>;
          messages: LlmMessage[];
          content: string;
          corrected: boolean;
      }
    | { status: 'default' }
    /** `llm`: no answer (error or exhausted); `too-large`: the request was over its cap even reduced. */
    | { status: 'failed'; reason: 'invalid' | 'llm' | 'too-large'; errors: SelectionError[] };

type ChosenRuns = {
    runs: PlannedRun[];
    language: string;
    origin: SelectionOrigin;
    notes: UserNote[];
    uncoveredParts?: string[];
};

/**
 * Choice of the modules from the question in two steps (spec 011, contracts/select.md): step 1 chooses the
 * modules with one correction; step 2 asks the settings of each run in parallel, each with the schema of its
 * own module and one correction; then the run names and the check of the question's numbers.
 */
async function chooseRuns(input: PlanInput, question: string): Promise<ChosenRuns> {
    const { places, quality, catalog, budget, logger } = input;
    const description = catalog.describe(quality);
    const sizes = [COMPOSE_CONFIG.CATEGORY_LIST_LIMIT, ...COMPOSE_CONFIG.CATEGORY_REDUCTION];
    const lists = sizes.map((size) => buildCategoryList(places, size));
    const ctx = { catalog, quality, categories: countCategories(places) };
    let uncoveredParts: string[] = [];
    const fallback = (notes: UserNote[], language = DEFAULT_LANGUAGE): ChosenRuns => ({
        runs: defaultRuns(catalog, quality),
        language,
        origin: 'fallback',
        notes,
        uncoveredParts,
    });

    // Step 1: the modules.
    const choiceSpec = {
        step: 'select' as const,
        inputCap: COMPOSE_CONFIG.SELECT_INPUT_CAP,
        maxOutputTokens: COMPOSE_CONFIG.SELECT_MAX_OUTPUT,
        jsonSchema: moduleChoiceJsonSchema(catalog.moduleIds()),
    };
    const first = await budget.call({
        ...choiceSpec,
        attempt: 1,
        candidates: lists.map((list) => choiceMessages(question, description, list)),
    });
    if (first.kind === 'too-large') return fallback([note('input-too-large')]);
    if (first.kind !== 'ok') return fallback([note('llm-unavailable')]);
    let corrected = false;
    let choiceCheck = checkChoice(first.content, ctx);
    let choiceIndex = first.index;
    if (!choiceCheck.ok) {
        logSelectionRejected(logger, 1, choiceCheck.errors);
        const errors = choiceCheck.errors;
        const second = await budget.call({
            ...choiceSpec,
            attempt: 2,
            candidates: [
                correctionMessages(
                    first.messages,
                    first.content,
                    errors.map((e) => e.message),
                ),
            ],
        });
        if (second.kind !== 'ok') return fallback(notesFromErrors(errors, quality));
        choiceCheck = checkChoice(second.content, ctx);
        if (!choiceCheck.ok) {
            logSelectionRejected(logger, 2, choiceCheck.errors);
            return fallback(notesFromErrors(choiceCheck.errors, quality));
        }
        choiceIndex = second.index;
        corrected = true;
    }
    budget.accept(choiceIndex);
    // The whole report in one language: the choice's question language mapped to a report language.
    const choice = { ...choiceCheck.choice, language: reportLanguageOf(choiceCheck.choice.language) };
    uncoveredParts = choice.uncovered.map((u) => u.part);
    // The part is the user's own words; a reason the LLM wrote in another language is left out (spec 012).
    const uncoveredTexts = choice.uncovered.map((u) =>
        u.reason.trim() === '' || foreignLanguage(u.reason, choice.language) ? u.part : `${u.part}: ${u.reason}`,
    );
    if (choice.runs.length === 0) {
        return fallback([note('question-not-covered', undefined, uncoveredTexts)], choice.language);
    }

    // Step 2: the settings of each run, in parallel; LAYOUT_RESERVE calls always stay for the layout.
    const hasRoom = () => budget.remaining() > COMPOSE_CONFIG.LAYOUT_RESERVE;
    const paramsSpec = (module: ModuleId) => ({
        step: 'params' as const,
        module,
        inputCap: COMPOSE_CONFIG.PARAMS_INPUT_CAP,
        maxOutputTokens: COMPOSE_CONFIG.PARAMS_MAX_OUTPUT,
        jsonSchema: moduleParamsJsonSchema(module, catalog.declaration(module).paramsSchema),
    });
    const askParams = async (run: { module: ModuleId; part: string }, index: number): Promise<RunOutcome> => {
        if (!hasRoom()) return { status: 'default' };
        const others = choice.runs.filter((_, j) => j !== index);
        const spec = paramsSpec(run.module);
        const firstAnswer = await budget.call({
            ...spec,
            attempt: 1,
            candidates: lists.map((list) =>
                paramsMessages(question, description, list, { module: run.module, part: run.part, others }),
            ),
        });
        if (firstAnswer.kind === 'exhausted') return { status: 'default' };
        if (firstAnswer.kind === 'too-large') return { status: 'failed', reason: 'too-large', errors: [] };
        if (firstAnswer.kind !== 'ok') return { status: 'failed', reason: 'llm', errors: [] };
        const firstParams = checkRunParams(run.module, firstAnswer.content, ctx);
        if (firstParams.ok) {
            budget.accept(firstAnswer.index);
            const { messages, content } = firstAnswer;
            return { status: 'ok', params: firstParams.params, messages, content, corrected: false };
        }
        logSelectionRejected(logger, 1, firstParams.errors, { step: 'params', run: index });
        if (!hasRoom()) return { status: 'failed', reason: 'invalid', errors: firstParams.errors };
        const errors = firstParams.errors.map((e) => e.message);
        const retry = await budget.call({
            ...spec,
            attempt: 2,
            candidates: [correctionMessages(firstAnswer.messages, firstAnswer.content, errors)],
        });
        if (retry.kind !== 'ok') return { status: 'failed', reason: 'invalid', errors: firstParams.errors };
        const retryParams = checkRunParams(run.module, retry.content, ctx);
        if (!retryParams.ok) {
            logSelectionRejected(logger, 2, retryParams.errors, { step: 'params', run: index });
            return { status: 'failed', reason: 'invalid', errors: retryParams.errors };
        }
        budget.accept(retry.index);
        return {
            status: 'ok',
            params: retryParams.params,
            messages: retry.messages,
            content: retry.content,
            corrected: true,
        };
    };
    const outcomes = await Promise.all(choice.runs.map((run, i) => askParams(run, i)));

    const notes: UserNote[] = [];
    if (uncoveredTexts.length > 0) notes.push(note('question-not-covered', undefined, uncoveredTexts));
    const failed = outcomes.filter((o) => o.status === 'failed');
    const usable = choice.runs
        .map((run, i) => ({ run, outcome: outcomes[i]! }))
        .filter((x) => x.outcome.status !== 'failed');
    if (usable.length === 0) {
        // Same notes as a failed one-step choice: the reason of the first failure decides.
        const first = failed[0]!;
        if (first.reason === 'too-large') return fallback([note('input-too-large')], choice.language);
        if (first.reason === 'llm') return fallback([note('llm-unavailable')], choice.language);
        return fallback(
            notesFromErrors(
                failed.flatMap((o) => o.errors),
                quality,
            ),
            choice.language,
        );
    }
    /** A note about one run: the English title for the summary, the module for the page (spec 011). */
    const runNote = (code: 'run-params-invalid' | 'run-params-default', module: ModuleId): UserNote => ({
        ...note(code, catalog.declaration(module).title),
        module,
    });
    for (const [i, outcome] of outcomes.entries()) {
        const module = choice.runs[i]!.module;
        if (outcome.status === 'default') notes.push(runNote('run-params-default', module));
        if (outcome.status === 'failed') {
            const categories = outcome.errors
                .filter((e) => e.code === 'category-not-found')
                .map((e) => String(e.category));
            notes.push(
                categories.length > 0
                    ? note('category-not-found', undefined, categories)
                    : runNote('run-params-invalid', module),
            );
        }
    }
    if (outcomes.some((o) => o.status === 'ok' && o.corrected)) corrected = true;
    const paramsOf = (o: RunOutcome) => (o.status === 'ok' ? o.params : {});
    let planned = assembleRuns(
        usable.map(({ run, outcome }) => ({ module: run.module, params: paramsOf(outcome) })),
    ).runs;

    // Numbers of the question that no setting uses (009 real runs): one round of correction, aimed at the runs
    // whose part names the number (research R6), kept only if fewer numbers are left out.
    const missing = numbersLeftOut(question, planned, choice.uncovered);
    if (missing.length > 0) {
        logger?.info('Selection numbers unused', { attempt: 1, count: missing.length });
        const asked = usable.filter((u) => u.outcome.status === 'ok');
        const named = asked.filter((u) => missing.some((n) => u.run.part.includes(n)));
        const targets = named.length > 0 ? named : asked;
        const retried = await Promise.all(
            targets.map(async (target) => {
                const outcome = target.outcome as Extract<RunOutcome, { status: 'ok' }>;
                if (!hasRoom()) return undefined;
                const answer = await budget.call({
                    ...paramsSpec(target.run.module),
                    attempt: 2,
                    candidates: [correctionMessages(outcome.messages, outcome.content, [numbersMessage(missing)])],
                });
                if (answer.kind !== 'ok') return undefined;
                const checked = checkRunParams(target.run.module, answer.content, ctx);
                return checked.ok ? { target, params: checked.params, index: answer.index } : undefined;
            }),
        );
        const fixes = retried.filter((r) => r !== undefined);
        const candidate = assembleRuns(
            usable.map((u) => ({
                module: u.run.module,
                params: fixes.find((f) => f.target === u)?.params ?? paramsOf(u.outcome),
            })),
        ).runs;
        const stillMissing = numbersLeftOut(question, candidate, choice.uncovered);
        if (fixes.length > 0 && stillMissing.length < missing.length) {
            for (const fix of fixes) budget.accept(fix.index);
            planned = candidate;
            corrected = true;
            if (stillMissing.length > 0) notes.push(note('question-number-unused', stillMissing.join(', ')));
        } else {
            notes.push(note('question-number-unused', missing.join(', ')));
        }
    }

    return {
        runs: planned,
        language: choice.language,
        origin: corrected ? 'llm-corrected' : 'llm',
        notes,
        uncoveredParts,
    };
}

/** Plans the runs (from the question or by default) and executes them into a new store. */
export async function planRuns(input: PlanInput): Promise<PlanResult> {
    const { question, places, quality, catalog } = input;
    const store = createResultStore();
    // The always-available explore module alone does not make a report (spec 009): same exit as before.
    const available = defaultModules(catalog, quality);
    if (available.length === 0) {
        const reasons = catalog
            .moduleIds()
            .filter((id) => catalog.declaration(id).inDefaultReport !== false)
            .map((id) => `${id}: ${quality.modules[id]?.reason ?? 'not available'}`)
            .join(' ');
        return {
            store,
            runs: [],
            refusedRuns: [],
            language: DEFAULT_LANGUAGE,
            origin: 'none',
            notes: [note('no-module-available', reasons)],
            uncoveredParts: [],
        };
    }

    const chosen = question
        ? await chooseRuns(input, question)
        : { runs: defaultRuns(catalog, quality), language: DEFAULT_LANGUAGE, origin: 'default' as const, notes: [] };

    const runs: ExecutedRun[] = [];
    const refusedRuns: PlanResult['refusedRuns'] = [];
    for (const planned of chosen.runs) {
        const request = { module: planned.module, params: planned.params, ...(planned.as ? { as: planned.as } : {}) };
        const outcome = catalog.run(request, places, quality, store, input.collection);
        if (outcome.status === 'ok') {
            runs.push({
                runId: outcome.runId,
                module: planned.module,
                params: store.params(outcome.runId),
                source: planned.source,
            });
        } else {
            refusedRuns.push({ module: planned.module, code: outcome.code, message: outcome.message });
        }
    }
    return {
        store,
        runs,
        refusedRuns,
        language: chosen.language,
        origin: chosen.origin,
        notes: chosen.notes,
        uncoveredParts: chosen.uncoveredParts ?? [],
    };
}
