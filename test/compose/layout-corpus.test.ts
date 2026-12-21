import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { describeKeys } from '../../src/compose/layout/prompt.js';
import { repairLayout } from '../../src/compose/layout/repair.js';
import { validateLayout } from '../../src/compose/layout/validate.js';
import type { ExecutedRun } from '../../src/compose/types.js';
import type { ModuleId } from '../../src/data/types.js';
import { createCatalog } from '../../src/modules/index.js';
import { createResultStore, type ResultStore } from '../../src/modules/store.js';
import type { CorpusEntry } from '../../scripts/real-runs.js';
import { milano, newYork } from '../modules/helpers.js';

/**
 * Real rejected layout answers (spec 012, Phase A, test/fixtures/layout-rejected/): rebuilt store from the fixture and
 * the effective settings, then validation and repairs, offline (SC-003).
 */
const DIR = new URL('../fixtures/layout-rejected/', import.meta.url);
const files = readdirSync(DIR)
    .filter((f) => f.endsWith('.json'))
    .sort();
const catalog = createCatalog();
const data = { milano: milano(), newYork: newYork() };

function rebuild(entry: CorpusEntry): { store: ResultStore; runs: ExecutedRun[] } {
    const fixture = data[entry.fixture as keyof typeof data];
    const store = createResultStore();
    const runs: ExecutedRun[] = [];
    for (const run of entry.runs) {
        const result = catalog.run(
            { module: run.module, params: run.params, ...(run.runId !== run.module ? { as: run.runId } : {}) },
            fixture.places,
            fixture.quality,
            store,
        );
        if (result.status !== 'ok') throw new Error(`${run.runId}: ${result.message}`);
        runs.push({ runId: run.runId, module: run.module as ModuleId, params: store.params(run.runId), source: 'llm' });
    }
    return { store, runs };
}

/** Outcome of one corpus entry: still rejected by the same validator, then repaired or not. */
function replay(entry: CorpusEntry) {
    const { store, runs } = rebuild(entry);
    const before = validateLayout(entry.program, store, catalog);
    const placeholders = describeKeys(runs, store, catalog).placeholders.map((p) => p.key);
    const repaired = repairLayout(entry.program, { store, catalog, language: entry.language, placeholders });
    const after = validateLayout(repaired.program, store, catalog, { language: entry.language });
    return { before, repaired, after };
}

describe('corpus of real rejected layouts (spec 012, SC-003)', () => {
    it('has the answers of the diagnostic run', () => {
        expect(files.length).toBeGreaterThanOrEqual(8);
    });

    it.each(files)('%s is still rejected as it was in the run', (file) => {
        const entry = JSON.parse(readFileSync(new URL(file, DIR), 'utf8')) as CorpusEntry;
        const { before } = replay(entry);
        expect(before.ok).toBe(false);
        if (!before.ok)
            expect([...new Set(before.errors.map((e) => e.code))].sort()).toEqual(
                [...new Set(entry.errors.map((e) => e.code))].sort(),
            );
    });

    it('at least 70% end in a layout of the LLM after the repairs', () => {
        const outcomes = files.map((file) => {
            const entry = JSON.parse(readFileSync(new URL(file, DIR), 'utf8')) as CorpusEntry;
            const { repaired, after } = replay(entry);
            return {
                file,
                ok: after.ok,
                repairs: repaired.repairs.map((r) => r.kind),
                errors: after.ok ? [] : after.errors.map((e) => e.code),
            };
        });
        console.log(
            outcomes
                .map(
                    (o) =>
                        `${o.file}: ${o.ok ? 'ok' : 'rejected'} [${[...new Set(o.repairs)].join(', ')}] ${o.errors.join(', ')}`,
                )
                .join('\n'),
        );
        const share = outcomes.filter((o) => o.ok).length / outcomes.length;
        expect(share).toBeGreaterThanOrEqual(0.7);
    });

    it('06-1: the English subtitles of an Italian report are gone after the repairs (every text in its language)', () => {
        const entry = JSON.parse(readFileSync(new URL('06-1.json', DIR), 'utf8')) as CorpusEntry;
        const { repaired, after } = replay(entry);
        expect(after.ok).toBe(true);
        for (const text of ['Leads found', 'Relative to the places found', 'Declared hours'])
            expect(repaired.program).not.toContain(text);
        expect(repaired.repairs.map((r) => r.kind)).toContain('text-dropped');
    });
});
