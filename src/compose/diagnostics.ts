import type { LayoutError } from './types.js';

/**
 * Layout diagnostics of the operator (spec 012, research R3). An environment variable of the actor version, which
 * only the actor owner can set: users of the public actor give only the input. Off unless exactly "on".
 */
export const LAYOUT_DIAGNOSTICS_ENV = 'REPORT_LAYOUT_DIAGNOSTICS';

/** Record of the run's key-value store with the rejected layout answers (only with diagnostics on). */
export const LAYOUT_REJECTED_KEY = 'LAYOUT_REJECTED';

export function layoutDiagnosticsOn(env: NodeJS.ProcessEnv): boolean {
    return env[LAYOUT_DIAGNOSTICS_ENV] === 'on';
}

/** A rejected layout answer as saved (data-model.md "Risposta rifiutata salvata"). Generated text: never logged. */
export interface RejectedLayout {
    attempt: 1 | 2;
    program: string;
    errors: LayoutError[];
}
