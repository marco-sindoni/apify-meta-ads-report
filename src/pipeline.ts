import { ACQUIRE, acquire, toAcquisitionRequest, type ApifyGateway } from './acquire/index.js';
import { readScraperPrice } from './acquire/pricing.js';
import { compose, type Composition, type LlmClient } from './compose/index.js';
import { LAYOUT_REJECTED_KEY } from './compose/diagnostics.js';
import { note } from './compose/notes.js';
import { validateAndNormalize } from './data/index.js';
import { INPUT_LIMITS, parseInputOrError, requestedAds, type ActorInput } from './input.js';
import { createCatalog } from './modules/catalog.js';
import { renderReport, type RenderedReport, type RunMetadata } from './render/index.js';
import type { DataProvenance } from './acquire/types.js';
import type { Ad, QualityReport } from './data/types.js';
import type { Catalog } from './modules/catalog.js';
import type { CollectionInfo } from './modules/types.js';
import { rawQuestionOf, type RunTrace } from './telemetry/index.js';
import {
    deliverReport,
    spendingCap,
    spendingLimitMessage,
    spendingReducedMessage,
    type Charger,
    type OutputStore,
    type RunSummary,
    type SearchCost,
    type SpendingCap,
} from './output/index.js';

export interface PipelineLogger {
    info(message: string, data?: Record<string, unknown>): void;
    warning(message: string, data?: Record<string, unknown>): void;
    error(message: string, data?: Record<string, unknown>): void;
}

export interface PipelineDeps {
    gateway: ApifyGateway;
    llm: LlmClient;
    logger: PipelineLogger;
    /** Prices and spending limit for stage 1b (spec 006); absent = no limit check. */
    charger?: Pick<Charger, 'pricing'>;
    /** Run record for telemetry (spec 013); the stages fill it as they go. */
    trace?: RunTrace;
    /** Operator layout diagnostics (spec 012, REPORT_LAYOUT_DIAGNOSTICS); absent = off. */
    layoutDiagnostics?: boolean;
}

/** Duration of each stage in milliseconds (spec 006 FR-018). */
export type StageTimings = Partial<Record<'input' | 'acquire' | 'validate' | 'compose' | 'render' | 'deliver', number>>;

export type FailureReason = 'input' | 'spending-limit' | 'acquire' | 'validate' | 'deliver';

/** Reason code of a failure, for telemetry (spec 013 data-model.md, "Esito e codice"). */
export type FailureCode = string;

/** Outcome of stages 1–7. `failed` ends the run with Actor.fail and no charge. */
export type PipelineOutcome =
    | { status: 'failed'; reason: FailureReason; code: FailureCode; message: string }
    | {
          status: 'rendered';
          question?: string;
          composition: Composition;
          report: RenderedReport;
          ads: Ad[];
          quality: QualityReport;
          provenance: DataProvenance;
          cap: SpendingCap;
          catalog: Catalog;
          timings: StageTimings;
      };

/** Acquisition failures caused by the customer's search or dataset, not by a fault (spec 013 data-model.md). */
const CUSTOMER_ACQUISITION_FAILURES: ReadonlySet<string> = new Set([
    'no-results',
    'dataset-not-found',
    'dataset-empty',
]);

/**
 * How complete the analyzed data may be: ads cut by the limit after validation, and in search mode whether the
 * scraper returned at least as many rows as asked (so it probably stopped early).
 */
export function collectionInfo(provenance: DataProvenance, quality: QualityReport): CollectionInfo {
    return {
        truncatedByLimit: quality.truncatedByLimit,
        searchLimitReached: provenance.mode === 'search' && provenance.rowsReceived >= provenance.maxAds,
    };
}

/** The input with the ads the spending limit covers, spread evenly over the advertisers. */
export function withAdLimit(input: ActorInput, applied: number): ActorInput {
    if (input.datasetId) return input;
    const pages = input.advertisers?.length ?? 0;
    return pages > 0
        ? { ...input, maxAdsPerAdvertiser: Math.max(1, Math.floor(applied / pages)) }
        : { ...input, maxAds: applied };
}

/** Header data of the report: page names from the ads, never the URLs typed. */
export function runMetadata(provenance: DataProvenance, ads: readonly Ad[]): RunMetadata {
    const source: RunMetadata['source'] =
        provenance.mode === 'dataset'
            ? { kind: 'dataset', datasetId: provenance.datasetId }
            : provenance.keyword !== undefined
              ? { kind: 'keyword', keyword: provenance.keyword, country: provenance.country ?? 'ALL' }
              : { kind: 'advertisers', names: [...new Set(ads.map((a) => a.advertiserName))] };
    return { source, adCount: ads.length, generatedAt: provenance.acquiredAt };
}

/**
 * Stages 1–7 of the actor (input → acquire → validate → normalize → analyze → compose → render), without Apify
 * globals: the gateway, the LLM, the map and the logger are injected, so the whole flow runs in tests. Nothing
 * here charges or stores output: output and charge are stage 8 (`runActor`, spec 006).
 */
export async function runPipeline(rawInput: unknown, deps: PipelineDeps): Promise<PipelineOutcome> {
    const { gateway, llm, logger, trace } = deps;
    const timings: StageTimings = {};
    let started = Date.now();
    const lap = (stage: keyof StageTimings) => {
        const now = Date.now();
        timings[stage] = now - started;
        started = now;
    };
    const catalog = createCatalog();
    if (trace) {
        trace.timings = timings;
        trace.enter('input');
        const raw = rawQuestionOf(rawInput);
        if (raw) trace.rawQuestion = raw;
    }
    const failed = (
        reason: FailureReason,
        code: FailureCode,
        message: string,
        kind: 'rejected' | 'failed' = 'rejected',
    ): PipelineOutcome => {
        trace?.fail(kind, code);
        return { status: 'failed', reason, code, message };
    };
    const parsed = parseInputOrError(rawInput);
    if (!parsed.ok) return failed('input', 'input-invalid', parsed.message);
    if (trace) trace.input = parsed.input;

    trace?.enter('spending-limit');

    // Stage 1b (spec 006 FR-012, spec 010 FR-006): the user's spending limit, before any paid work. In search mode
    // the limit covers the scraper run too: its price is read only when there is a limit to split.
    const pricing = deps.charger?.pricing() ?? {
        payPerEvent: false,
        prices: {},
        maxTotalChargeUsd: Infinity,
        chargedUsd: 0,
    };
    let search: SearchCost | undefined;
    if (!parsed.input.datasetId && pricing.payPerEvent && Number.isFinite(pricing.maxTotalChargeUsd)) {
        const price = await readScraperPrice(gateway);
        if (price.source === 'fallback') {
            logger.warning(
                'Could not read the scraper price list; using the highest known price ' +
                    `(${price.pricePerAd} $ per ad) to reserve the budget.`,
            );
        }
        search = {
            sources: Math.max(parsed.input.advertisers?.length ?? 1, 1),
            overshootPerSource: ACQUIRE.scraperOvershootPerSource,
            scraperPricePerAd: price.pricePerAd,
            scraperStartReserveUsd: ACQUIRE.scraperStartReserveUsd,
            scraperMinimumUsd: price.minimumChargeUsd,
            llmReserveUsd: ACQUIRE.llmReserveUsd,
        };
    }
    const limit = spendingCap(
        pricing,
        parsed.input.datasetId ? INPUT_LIMITS.datasetMaxAds : requestedAds(parsed.input),
        search,
    );
    if (limit.kind === 'insufficient') {
        logger.error('Spending limit too low for a report', {
            limitUsd: limit.limitUsd,
            requiredUsd: limit.requiredUsd,
        });
        return failed('spending-limit', 'spending-limit', spendingLimitMessage(limit));
    }
    const input = withAdLimit(parsed.input, limit.applied);
    lap('input');
    trace?.enter('acquire');

    const request = toAcquisitionRequest(input);
    if (request.mode === 'dataset') request.maxAds = Math.min(request.maxAds, limit.applied);
    if (request.mode === 'search' && limit.scraperBudgetUsd !== undefined) {
        request.maxTotalChargeUsd = limit.scraperBudgetUsd;
    }
    if (request.mode === 'dataset' && request.ignoredSearch) {
        logger.warning('Both a dataset ID and a search were given: using the dataset, the search is ignored.');
    }
    logger.info('Acquiring data', { mode: request.mode, maxAds: request.maxAds });

    const acquired = await acquire(request, gateway);
    if (acquired.status === 'failed') {
        logger.error('Data acquisition failed', { reason: acquired.reason, ...acquired.details });
        const kind = CUSTOMER_ACQUISITION_FAILURES.has(acquired.reason) ? 'rejected' : 'failed';
        return failed('acquire', acquired.reason, acquired.message, kind);
    }
    logger.info('Data acquired', { ...acquired.provenance });
    if (trace) trace.provenance = acquired.provenance;
    lap('acquire');
    trace?.enter('validate');

    const validation = validateAndNormalize(acquired.rows, {
        language: input.reportLanguage,
        collectedAt: acquired.provenance.acquiredAt,
        maxAds: request.maxAds,
    });
    if (validation.status === 'rejected') {
        logger.error('Dataset rejected', { reason: validation.reason, ...validation.details });
        return failed('validate', validation.reason, validation.message);
    }
    // An existing dataset may be smaller than what the limit covers: then nothing was reduced.
    const cap: SpendingCap =
        request.mode === 'dataset' && validation.quality.truncatedByLimit === 0
            ? { kind: 'none', requested: limit.applied, applied: limit.applied }
            : limit;
    if (cap.kind === 'reduced') logger.warning(spendingReducedMessage(cap));
    if (trace) {
        trace.cap = cap;
        trace.quality = validation.quality;
        trace.adsAnalyzed = validation.ads.length;
    }
    logger.info('Dataset accepted', {
        ads: validation.ads.length,
        advertisers: validation.quality.profile.advertiserCount,
        modules: validation.quality.modules,
    });

    lap('validate');
    trace?.enter('compose');

    // Stages 5–6: module choice from the question, module runs and layout (spec 004).
    const composition = await compose({
        ...(input.question ? { question: input.question } : {}),
        ads: validation.ads,
        quality: validation.quality,
        context: {
            collection: collectionInfo(acquired.provenance, validation.quality),
            collectedAt: acquired.provenance.acquiredAt,
        },
        catalog,
        llm,
        logger,
        ...(deps.layoutDiagnostics ? { layoutDiagnostics: true } : {}),
    });
    logger.info('Composition summary', {
        runs: composition.runs.map((r) => ({ runId: r.runId, module: r.module, source: r.source })),
        refusedRuns: composition.refusedRuns.map((r) => ({ module: r.module, code: r.code })),
        origin: composition.origin,
        notes: composition.notes.map((n) => n.code),
        calls: composition.usage.calls.length,
        inputTokens: composition.usage.totalInputTokens,
        outputTokens: composition.usage.totalOutputTokens,
        cost: composition.usage.totalCost,
    });

    // Spec 010 FR-008: a run reduced by the spending limit says so in the report too (numbers in the summary).
    if (cap.kind === 'reduced')
        composition.notes.push(note('spending-limit-reduced', `${cap.requested} → ${cap.applied}`));
    if (trace) trace.composition = composition;
    lap('compose');
    trace?.enter('render');

    // Stage 7: self-contained HTML report (spec 005).
    const report = renderReport(composition, runMetadata(acquired.provenance, validation.ads), {
        catalog,
        logger,
    });
    const placeholders = report.warnings.filter((w) => w.startsWith('Placeholder')).length;
    const pruned = report.warnings.filter((w) => w.startsWith('Unreachable')).length;
    logger.info(
        `Report rendered: ${report.bytes} bytes, layout ${report.layoutOrigin}, language ${report.locale.language}, ` +
            `${placeholders} placeholders missing, ${pruned} statements pruned.`,
    );
    if (trace) trace.report = report;
    lap('render');
    return {
        status: 'rendered',
        ...(input.question ? { question: input.question } : {}),
        composition,
        report,
        ads: validation.ads,
        quality: validation.quality,
        provenance: acquired.provenance,
        cap,
        catalog,
        timings,
    };
}

export interface ActorDeps extends PipelineDeps {
    output: OutputStore;
    charger: Charger;
    /** Run id for the idempotency keys of the charges. */
    runId: string;
}

/** Outcome of the whole run (stages 1–8). */
export type ActorOutcome =
    | { status: 'failed'; reason: FailureReason; code: FailureCode; message: string }
    | {
          status: 'delivered';
          summary: RunSummary;
          charged: { event: string; requested: number; charged: number; error?: string }[];
          timings: StageTimings;
      };

/**
 * The whole run: stages 1–7, then stage 8 (spec 006: output, summary, charge). Nothing is charged before the three
 * outputs are saved; every failure before that ends with `failed` and no event.
 */
export async function runActor(rawInput: unknown, deps: ActorDeps): Promise<ActorOutcome> {
    const rendered = await runPipeline(rawInput, deps);
    if (rendered.status === 'failed') return rendered;
    const started = Date.now();
    deps.trace?.enter('deliver');
    const delivered = await deliverReport(rendered, deps);
    if (delivered.status === 'failed') {
        deps.trace?.fail('failed', 'deliver-failed');
        return { status: 'failed', reason: 'deliver', code: 'deliver-failed', message: delivered.message };
    }
    const timings = { ...rendered.timings, deliver: Date.now() - started };
    await saveRejectedLayouts(rendered.composition, deps);
    const events = Object.fromEntries(delivered.charged.map((c) => [c.event, c.charged]));
    if (deps.trace) {
        deps.trace.timings = timings;
        deps.trace.charged = events;
        deps.trace.enter('done');
    }
    deps.logger.info(
        `Run output saved: report ${delivered.outputs.reportBytes} bytes, ads.json ${delivered.outputs.detailsBytes} ` +
            `bytes, summary ${delivered.outputs.summaryBytes} bytes.`,
        { events, timingsMs: timings },
    );
    return { status: 'delivered', summary: delivered.summary, charged: delivered.charged, timings };
}

/**
 * Operator diagnostics (spec 012): the rejected layout answers go to the run's key-value store, after the outputs and
 * the charges, never into the dataset or the log. Best effort: a failure here never fails the run.
 */
async function saveRejectedLayouts(composition: Composition, deps: ActorDeps): Promise<void> {
    if (!deps.layoutDiagnostics || !composition.rejectedLayouts?.length) return;
    try {
        await deps.output.saveRecord(
            LAYOUT_REJECTED_KEY,
            JSON.stringify(composition.rejectedLayouts, null, 2),
            'application/json; charset=utf-8',
        );
        deps.logger.info('Layout diagnostics saved', { answers: composition.rejectedLayouts.length });
    } catch (err) {
        deps.logger.warning('Layout diagnostics not saved', {
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
