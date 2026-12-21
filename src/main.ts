import { Actor, log } from 'apify';
import { createApifyGateway } from './acquire/index.js';
import { LAYOUT_DIAGNOSTICS_ENV, layoutDiagnosticsOn } from './compose/diagnostics.js';
import { createOpenRouterClient } from './compose/llm/openrouter.js';
import { createApifyCharger, createApifyOutputStore } from './output/index.js';
import { runActor } from './pipeline.js';
import {
    buildTelemetryRecord,
    createApifyTelemetrySink,
    createRunTrace,
    readTelemetryConfig,
    sendTelemetry,
    TELEMETRY_ENV,
} from './telemetry/index.js';

/**
 * Entry point. Stages (specs/001-meta-ads-report):
 *   1. input          → parse and validate the actor input
 *   2. acquire        → run the Meta Ad Library scraper, or read an existing dataset
 *   3. validate       → format check on a sample, field coverage, reject without charging
 *   4. normalize      → Ad model: running days, platforms, offers and angles, EU/UK reach
 *   5. analyze        → the module catalog runs the analyses in code
 *   6. compose        → the LLM picks modules and layout from aggregates only
 *   7. render         → self-contained HTML report
 *   8. output/charge  → report.html, ads.json, summary item, pay-per-event after the three are saved
 *   9. telemetry      → one anonymous record in the operator's dataset, after everything else
 * Before acquisition (stage 1b) the user's spending limit may reduce the number of ads or stop the run without
 * charging. All stages live in pipeline.ts (runActor). Nothing before stage 8 charges: every failure ends the run
 * with Actor.fail and no event. Stage 9 never changes the report, the charges or the outcome.
 */
await Actor.init();

const trace = createRunTrace(Date.now());
// Telemetry: off unless the operator turned it on (spec 013 FR-008). Never logs the token.
const telemetry = readTelemetryConfig(process.env);
if (telemetry.problems.length > 0) {
    log.warning(`Telemetry (${TELEMETRY_ENV.switch}) left off: ${telemetry.problems.join('; ')}`);
}
let error: unknown;
let failMessage: string | undefined;

try {
    // Operator layout diagnostics (spec 012): saves rejected layout answers; only for tests on the project fixtures.
    const layoutDiagnostics = layoutDiagnosticsOn(process.env);
    if (layoutDiagnostics) log.warning(`${LAYOUT_DIAGNOSTICS_ENV} is on: rejected layout answers are saved.`);
    const outcome = await runActor(await Actor.getInput(), {
        gateway: createApifyGateway(),
        llm: createOpenRouterClient(),
        logger: log,
        output: createApifyOutputStore(),
        charger: createApifyCharger(),
        runId: Actor.configuration.actorRunId ?? 'local',
        trace,
        ...(layoutDiagnostics ? { layoutDiagnostics } : {}),
    });
    if (outcome.status === 'failed') failMessage = outcome.message;
} catch (err) {
    error = err;
    failMessage = err instanceof Error ? err.message : String(err);
}

// Stage 9 before Actor.fail/exit, which end the process: the outcome is already decided and charged.
const config = telemetry.config;
await sendTelemetry(
    config ? createApifyTelemetrySink(config) : undefined,
    () =>
        buildTelemetryRecord(trace, {
            env: process.env,
            ...(config?.operatorUserId ? { operatorUserId: config.operatorUserId } : {}),
            now: new Date(),
            ...(error !== undefined ? { error } : {}),
        }),
    log,
);

if (failMessage !== undefined) await Actor.fail(failMessage);
await Actor.exit();
