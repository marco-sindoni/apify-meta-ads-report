import type { DataProvenance } from '../acquire/types.js';
import type { Composition } from '../compose/index.js';
import type { Place, QualityReport } from '../data/types.js';
import type { Catalog } from '../modules/catalog.js';
import type { RenderedReport } from '../render/index.js';
import type { SpendingCap } from './budget.js';
import { chargeDelivered, chargePlan, type ChargeLine, type ChargeLogger, type Charger } from './charge.js';
import { OUTPUT } from './constants.js';
import { buildPlacesDetail } from './details.js';
import type { OutputStore } from './store.js';
import { buildSummary, summaryBytes, type RunSummary } from './summary.js';

export {
    spendingCap,
    spendingLimitMessage,
    spendingReducedMessage,
    type SearchCost,
    type SpendingCap,
} from './budget.js';
export { chargePlan, createApifyCharger, type Charger, type ChargerPricing } from './charge.js';
export { EVENTS, OUTPUT } from './constants.js';
export { createApifyOutputStore, type OutputStore } from './store.js';
export { RunSummarySchema, type RunSummary } from './summary.js';

export interface DeliveryLogger extends ChargeLogger {
    info(message: string, data?: Record<string, unknown>): void;
}

/** Everything stage 8 needs from stages 1–7. */
export interface DeliveryInput {
    question?: string;
    composition: Composition;
    report: RenderedReport;
    places: readonly Place[];
    quality: QualityReport;
    provenance: DataProvenance;
    cap: SpendingCap;
    catalog: Catalog;
}

export interface DeliveryDeps {
    output: OutputStore;
    charger: Charger;
    logger: DeliveryLogger;
    /** Run id for idempotency keys; any stable string locally. */
    runId: string;
}

export type DeliveryOutcome =
    | { status: 'failed'; message: string }
    | {
          status: 'delivered';
          summary: RunSummary;
          charged: ChargeLine[];
          outputs: { reportBytes: number; detailsBytes: number; summaryBytes: number };
      };

/**
 * Stage 8 (spec 006): report.html → places.json → summary → charge → status message. Nothing is charged unless the
 * three outputs are saved (FR-011); a charging error does not fail the run (FR-015).
 */
export async function deliverReport(input: DeliveryInput, deps: DeliveryDeps): Promise<DeliveryOutcome> {
    const { output, charger, logger } = deps;
    let summary: RunSummary;
    let detailsBytes: number;
    try {
        await output.saveRecord(OUTPUT.reportKey, input.report.html, OUTPUT.reportContentType);
        const details = buildPlacesDetail(input);
        if (details.trimmed) {
            logger.warning(`places.json over ${OUTPUT.detailsMaxBytes} bytes: serviceHours and attributes left out.`);
        }
        await output.saveRecord(OUTPUT.detailsKey, details.json, OUTPUT.detailsContentType);
        detailsBytes = Buffer.byteLength(details.json, 'utf8');
        const urls = {
            report: await output.publicUrl(OUTPUT.reportKey),
            details: await output.publicUrl(OUTPUT.detailsKey),
        };
        summary = buildSummary({ ...input, placesAnalyzed: input.places.length, urls });
        await output.pushSummary(summary);
    } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        logger.error('Saving the run output failed: nothing is charged.', { error: message });
        return { status: 'failed', message: `Saving the report failed: ${message}` };
    }

    const plan = chargePlan(input.places.length, input.composition.runs.length, charger);
    let charged: ChargeLine[];
    if (charger.pricing().payPerEvent) {
        charged = await chargeDelivered(plan, charger, deps.runId, logger);
    } else {
        // Owner runs, local runs and an actor not yet monetized: nothing to charge, and no limit warnings.
        logger.info('Not a pay-per-event run: nothing charged.', { planned: plan.toCharge });
        charged = Object.entries(plan.toCharge).map(([event, requested]) => ({
            event: event as ChargeLine['event'],
            requested,
            charged: 0,
        }));
    }

    try {
        await output.setStatus(`Report ready: ${input.places.length} places analyzed. ${summary.reportUrl}`, true);
    } catch (err) {
        logger.warning('Could not set the status message.', {
            error: err instanceof Error ? err.message : String(err),
        });
    }

    return {
        status: 'delivered',
        summary,
        charged,
        outputs: { reportBytes: input.report.bytes, detailsBytes, summaryBytes: summaryBytes(summary) },
    };
}
