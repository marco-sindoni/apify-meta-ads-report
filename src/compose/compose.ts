import { log } from 'apify';
import type { Place, QualityReport } from '../data/types.js';
import { createCatalog, type Catalog } from '../modules/catalog.js';
import type { ResultStore } from '../modules/store.js';
import type { CollectionInfo } from '../modules/types.js';
import { CallBudget, type CallLogger } from './budget.js';
import { COMPOSE_CONFIG } from './config.js';
import { correctionMessages, layoutHints } from './correction.js';
import { buildFallbackLayout } from './layout/fallback.js';
import { buildLayoutContext, describeKeys, layoutMessages } from './layout/prompt.js';
import { repairLayout } from './layout/repair.js';
import { salvageLayout } from './layout/salvage.js';
import { validateLayout } from './layout/validate.js';
import type { LlmClient } from './llm/types.js';
import { dedupeNotes, note } from './notes.js';
import { planRuns } from './select/plan.js';
import type { RejectedLayout } from './diagnostics.js';
import type {
    Composition,
    ExecutedRun,
    LayoutError,
    LayoutOrigin,
    LayoutRepairs,
    RepairKind,
    UserNote,
} from './types.js';

export interface ComposeInput {
    question?: string;
    places: readonly Place[];
    quality: QualityReport;
    /** How complete the data may be, for the modules (spec 007). Default: complete. */
    collection?: CollectionInfo;
    /** Default: createCatalog(). */
    catalog?: Catalog;
    llm: LlmClient;
    /** Default: the Apify logger. Receives no question and no scraped text. */
    logger?: CallLogger;
    /** Operator diagnostics (spec 012): keep the rejected layout answers in the composition. Default: off. */
    layoutDiagnostics?: boolean;
}

interface LayoutOutcome {
    layout: NonNullable<Composition['layout']>;
    origin: LayoutOrigin;
    notes: UserNote[];
    repairs?: LayoutRepairs;
}

const toLayout = (v: { program: string; dataKeys: string[]; placeholders: string[] }) => ({
    program: v.program,
    dataKeys: v.dataKeys,
    placeholders: v.placeholders,
});

/**
 * "code@Component.prop" when the message starts with a library component and prop, "code@Component"
 * for an argument count error of the parser, else undefined.
 */
export function errorPlace(e: LayoutError): string | undefined {
    const match = /^([A-Z][A-Za-z]*\.[a-z][A-Za-z]*)\b/.exec(e.message) ?? /^([A-Z][A-Za-z]*) takes \d/.exec(e.message);
    return match ? `${e.code}@${match[1]}` : undefined;
}

const formatError = (e: LayoutError) => `[${e.code}${e.statementId ? ` in ${e.statementId}` : ''}] ${e.message}`;

/** Layout step: one call, validation, one correction, then the fallback built by code (FR-012–FR-018). */
async function composeLayout(
    question: string | undefined,
    language: string,
    runs: readonly ExecutedRun[],
    store: ResultStore,
    catalog: Catalog,
    budget: CallBudget,
    logger: CallLogger,
    rejected?: RejectedLayout[],
    rejections: NonNullable<Composition['layoutRejections']> = [],
): Promise<LayoutOutcome> {
    // Error codes and the component.prop they point at (closed vocabulary of the library): never the
    // generated program or its text (spec 006, first real runs; places added after the 008 real runs).
    const logRejected = (attempt: 1 | 2, program: string, errors: readonly LayoutError[]) => {
        rejections.push({ attempt, codes: [...new Set(errors.map((e) => e.code))] });
        logger.info('Layout rejected', {
            attempt,
            errors: [...new Set(errors.map((e) => e.code))],
            places: [...new Set(errors.map(errorPlace).filter((p): p is string => p !== undefined))],
            kinds: [...new Set(errors.map((e) => e.kind).filter((k) => k !== undefined))],
        });
        // Generated text only into the diagnostics record, never into the log (principle III).
        rejected?.push({ attempt, program, errors: [...errors] });
    };
    const fallback = (notes: UserNote[]): LayoutOutcome => {
        const program = buildFallbackLayout(runs, store, catalog, language);
        const checked = validateLayout(program, store, catalog);
        // The fallback is valid by construction (tested); a failure here is a bug.
        if (!checked.ok) throw new Error(`Fallback layout is invalid: ${checked.errors.map(formatError).join(' ')}`);
        return { layout: toLayout(checked), origin: 'fallback', notes };
    };
    if (runs.length === 0) return fallback([]);

    const sizes = [undefined, ...COMPOSE_CONFIG.SELECTION_REDUCTION];
    const candidates = sizes.map((topK) =>
        layoutMessages(buildLayoutContext(language, runs, store, catalog, topK), question),
    );
    const spec = {
        step: 'layout' as const,
        inputCap: COMPOSE_CONFIG.LAYOUT_INPUT_CAP,
        maxOutputTokens: COMPOSE_CONFIG.LAYOUT_MAX_OUTPUT,
    };

    const first = await budget.call({ ...spec, attempt: 1, candidates });
    if (first.kind === 'too-large') return fallback([note('input-too-large')]);
    if (first.kind !== 'ok') return fallback([note('llm-unavailable')]);
    const firstCheck = validateLayout(first.content, store, catalog, { language });
    if (firstCheck.ok) {
        budget.accept(first.index);
        return { layout: toLayout(firstCheck), origin: 'llm', notes: [] };
    }
    logRejected(1, first.content, firstCheck.errors);

    // Repairs by code before asking for a correction (spec 012, contracts/layout-repair.md).
    const repairContext = {
        store,
        catalog,
        language,
        placeholders: describeKeys(runs, store, catalog).placeholders.map((p) => p.key),
    };
    const kinds = new Set<RepairKind>();
    const tryRepair = (attempt: 1 | 2, program: string) => {
        const repaired = repairLayout(program, repairContext);
        if (!repaired.changed) return { program, check: undefined, empty: false };
        const validated = validateLayout(repaired.program, store, catalog, { language });
        // A repair that leaves no data on the page (every element dropped) is not a report: keep the rejection.
        const empty = validated.ok && validated.dataKeys.length === 0 && validated.placeholders.length === 0;
        const check: typeof validated = empty
            ? { ok: false, errors: [{ code: 'missing-root', message: 'The repaired layout shows no data.' }] }
            : validated;
        logger.info('Layout repaired', {
            attempt,
            repairs: [...new Set(repaired.repairs.map((r) => r.kind))],
            kept: check.ok,
        });
        for (const r of repaired.repairs) kinds.add(r.kind);
        return { program: repaired.program, check, empty };
    };
    const repairsOf = (droppedStatements = 0): LayoutRepairs => ({ kinds: [...kinds], droppedStatements });

    const firstRepair = tryRepair(1, first.content);
    if (firstRepair.check?.ok) {
        budget.accept(first.index);
        return { layout: toLayout(firstRepair.check), origin: 'llm-repaired', notes: [], repairs: repairsOf() };
    }
    // The correction sees the repaired program and only the errors left, when the repairs left fewer to fix.
    const better =
        firstRepair.check !== undefined &&
        !firstRepair.check.ok &&
        !firstRepair.empty &&
        firstRepair.check.errors.length < firstCheck.errors.length;
    const toCorrect = better ? firstRepair.program : first.content;
    const errorsLeft =
        better && firstRepair.check && !firstRepair.check.ok ? firstRepair.check.errors : firstCheck.errors;

    const second = await budget.call({
        ...spec,
        attempt: 2,
        candidates: [
            correctionMessages(first.messages, toCorrect, errorsLeft.map(formatError), layoutHints(errorsLeft)),
        ],
    });
    if (second.kind !== 'ok') return fallback([note('layout-fallback')]);
    const secondCheck = validateLayout(second.content, store, catalog, { language });
    if (secondCheck.ok) {
        budget.accept(second.index);
        return { layout: toLayout(secondCheck), origin: 'llm-corrected', notes: [] };
    }
    logRejected(2, second.content, secondCheck.errors);
    const secondRepair = tryRepair(2, second.content);
    if (secondRepair.check?.ok) {
        budget.accept(second.index);
        return {
            layout: toLayout(secondRepair.check),
            origin: 'llm-corrected-repaired',
            notes: [],
            repairs: repairsOf(),
        };
    }
    // Partial fallback (spec 012, US4): drop the few statements still broken, keep the rest.
    const useRepaired = secondRepair.check !== undefined && !secondRepair.check.ok && !secondRepair.empty;
    const base = useRepaired ? secondRepair.program : second.content;
    const baseErrors =
        useRepaired && secondRepair.check && !secondRepair.check.ok ? secondRepair.check.errors : secondCheck.errors;
    const salvaged = salvageLayout(base, baseErrors, { store, catalog, language, runs });
    if (salvaged) {
        const check = validateLayout(salvaged.program, store, catalog, { language });
        logger.info('Layout salvaged', {
            droppedStatements: salvaged.droppedStatements,
            addedRuns: salvaged.addedRuns.length,
            kept: check.ok,
        });
        if (check.ok) {
            budget.accept(second.index);
            return {
                layout: toLayout(check),
                origin: 'llm-partial',
                notes: [],
                repairs: repairsOf(salvaged.droppedStatements),
            };
        }
    }
    return fallback([note('layout-fallback')]);
}

/**
 * Chooses the modules from the question, runs them and lays out the report (contracts/compose.md).
 * Never throws for LLM or validation problems: they end in a default selection or the fallback layout.
 */
export async function compose(input: ComposeInput): Promise<Composition> {
    const catalog = input.catalog ?? createCatalog();
    const logger = input.logger ?? log;
    const budget = new CallBudget(input.llm, logger);
    const question = input.question?.trim() || undefined;

    const plan = await planRuns({
        ...(question ? { question } : {}),
        places: input.places,
        quality: input.quality,
        ...(input.collection ? { collection: input.collection } : {}),
        catalog,
        budget,
        logger,
    });

    let layout: LayoutOutcome | undefined;
    const rejected: RejectedLayout[] | undefined = input.layoutDiagnostics ? [] : undefined;
    const layoutRejections: NonNullable<Composition['layoutRejections']> = [];
    if (plan.origin !== 'none') {
        layout = await composeLayout(
            question,
            plan.language,
            plan.runs,
            plan.store,
            catalog,
            budget,
            logger,
            rejected,
            layoutRejections,
        );
    }

    const composition: Composition = {
        language: plan.language,
        runs: plan.runs,
        refusedRuns: plan.refusedRuns,
        store: plan.store,
        ...(layout ? { layout: layout.layout } : {}),
        origin: { selection: plan.origin, layout: layout?.origin ?? 'none' },
        notes: dedupeNotes([...plan.notes, ...(layout?.notes ?? [])]),
        usage: budget.usage(),
        ...(rejected && rejected.length > 0 ? { rejectedLayouts: rejected } : {}),
        ...(layout?.repairs ? { layoutRepairs: layout.repairs } : {}),
        uncoveredParts: plan.uncoveredParts,
        layoutRejections,
    };

    budget.logCalls();
    logger.info('Composition done', {
        runs: composition.runs.map((r) => r.runId),
        origin: composition.origin,
        notes: composition.notes.map((n) => n.code),
        calls: composition.usage.calls.length,
        inputTokens: composition.usage.totalInputTokens,
        outputTokens: composition.usage.totalOutputTokens,
        cost: composition.usage.totalCost,
        costEstimated: composition.usage.costEstimated,
    });
    return composition;
}
