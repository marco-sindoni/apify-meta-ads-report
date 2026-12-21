import type { DataProvenance } from '../acquire/types.js';
import type { Composition } from '../compose/index.js';
import type { QualityReport } from '../data/types.js';
import type { ActorInput } from '../input.js';
import type { SpendingCap } from '../output/budget.js';
import type { RenderedReport } from '../render/index.js';

/** Stages as recorded in telemetry (data-model.md TelemetryRecord.stage). */
export type TraceStage =
    'input' | 'spending-limit' | 'acquire' | 'validate' | 'compose' | 'render' | 'deliver' | 'done';

/** Whether a known failure is the customer's data or input (`rejected`) or a fault (`failed`). */
export type FailureKind = 'rejected' | 'failed';

/**
 * What a run has collected so far (spec 013 research R9). The pipeline fills it stage by stage, so even an
 * unexpected error halfway has a stage and the data gathered until then. Plain data: the record is built from it.
 */
export interface RunTrace {
    readonly startedAt: number;
    stage: TraceStage;
    failure?: { kind: FailureKind; code: string };
    /** The question as typed, kept even when the input is invalid. Redacted when the record is built. */
    rawQuestion?: string;
    input?: ActorInput;
    cap?: SpendingCap;
    provenance?: DataProvenance;
    quality?: QualityReport;
    placesAnalyzed?: number;
    composition?: Composition;
    report?: RenderedReport;
    charged?: Record<string, number>;
    timings?: Partial<Record<string, number>>;
    enter(stage: TraceStage): void;
    fail(kind: FailureKind, code: string): void;
}

export function createRunTrace(startedAt: number): RunTrace {
    return {
        startedAt,
        stage: 'input',
        enter(stage) {
            this.stage = stage;
        },
        fail(kind, code) {
            this.failure = { kind, code };
        },
    };
}

/** The question from raw input, before validation (an invalid input still tells what customers ask). */
export function rawQuestionOf(raw: unknown): string | undefined {
    if (typeof raw !== 'object' || raw === null) return undefined;
    const q = (raw as Record<string, unknown>).question;
    return typeof q === 'string' && q.trim() ? q : undefined;
}
