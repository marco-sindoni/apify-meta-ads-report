import { runActor, type ActorDeps } from '../../src/pipeline.js';
import { buildTelemetryRecord, createRunTrace, type TelemetryRecord } from '../../src/telemetry/index.js';

/** Runs the actor like main.ts (spec 013): trace in the deps, exception caught, record built at the end. */
export async function runWithTelemetry(
    input: unknown,
    deps: ActorDeps,
    env: Record<string, string | undefined> = {},
    operatorUserId?: string,
): Promise<{ record: TelemetryRecord; outcome?: Awaited<ReturnType<typeof runActor>>; error?: unknown }> {
    const trace = createRunTrace(Date.parse('2027-01-15T10:00:00Z'));
    let outcome: Awaited<ReturnType<typeof runActor>> | undefined;
    let error: unknown;
    try {
        outcome = await runActor(input, { ...deps, trace });
    } catch (err) {
        error = err;
    }
    const record = buildTelemetryRecord(trace, {
        env,
        ...(operatorUserId ? { operatorUserId } : {}),
        now: new Date('2027-01-15T10:00:30Z'),
        ...(error !== undefined ? { error } : {}),
    });
    return { record, ...(outcome ? { outcome } : {}), ...(error !== undefined ? { error } : {}) };
}
