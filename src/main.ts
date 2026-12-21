import { Actor, log } from 'apify';
import { createApifyGateway } from './acquire/index.js';
import { LAYOUT_DIAGNOSTICS_ENV, layoutDiagnosticsOn } from './compose/diagnostics.js';
import { createOpenRouterClient } from './compose/llm/openrouter.js';
import { createApifyCharger, createApifyOutputStore } from './output/index.js';
import { runActor } from './pipeline.js';
import { createMapDeps, MAP_ENV, readMapConfig } from './render/index.js';
import {
    buildTelemetryRecord,
    createApifyTelemetrySink,
    createRunTrace,
    readTelemetryConfig,
    sendTelemetry,
    TELEMETRY_ENV,
} from './telemetry/index.js';

/**
 * Entry point. Pipeline (each stage is specified in specs/ before it is implemented):
 *   1. input          → parse and validate actor input                         (spec 002)
 *   2. acquire        → run Google Maps Scraper, or read an existing dataset   (spec 002)
 *   3. validate       → format check on a sample, field coverage, reject without charging (spec 001)
 *   4. normalize      → Place model, opening-hours parsing, closed places excluded        (spec 001)
 *   5. analyze        → module catalog runs analysis modules in code (spec 003)
 *   6. compose        → LLM picks modules and layout from aggregates only (spec 004)
 *   7. render         → self-contained HTML report (spec 005)
 *   8. output/charge  → report.html, places.json, summary item, pay-per-event after the three are saved (spec 006)
 *   9. telemetry      → one anonymous record in the operator's dataset, after everything else (spec 013)
 * Before acquisition (stage 1b) the user's spending limit may reduce maxPlaces or stop the run without charging.
 * All stages live in pipeline.ts (runActor). Nothing before stage 8 charges: every failure ends the run with
 * Actor.fail and no event. Stage 9 never changes the report, the charges or the outcome.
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
    // Street map background from OpenFreeMap: on unless the operator wrote REPORT_MAP_TILES=off (spec 014 FR-006).
    const map = readMapConfig(process.env);
    if (map.problems.length > 0) log.warning(`Map background (${MAP_ENV.switch}): ${map.problems.join('; ')}`);
    const mapDeps = createMapDeps(map.config, process.env.ACTOR_BUILD_NUMBER?.trim() || 'local');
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
        ...(mapDeps ? { map: mapDeps } : {}),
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
