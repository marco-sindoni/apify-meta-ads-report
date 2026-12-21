import { describe, expect, it } from 'vitest';
import { compose } from '../../src/compose/index.js';
import { LAYOUT_REJECTED_KEY, layoutDiagnosticsOn } from '../../src/compose/diagnostics.js';
import { runActor } from '../../src/pipeline.js';
import { actorDeps } from '../output/fakes.js';
import { milano } from '../modules/helpers.js';
import { FakeLlm, selection } from './fake-llm.js';

const MARKER = 'GENERATEDTEXTMARKER';
/** Rejected for a forbidden function, whatever the repairs of spec 012 do: the marker sits in a title. */
const REJECTED = `root = Stack([CardHeader("${MARKER}"), Table([Col("Nome", @Each(q, "item", item.name))])])
q = Query("get_report_data", {key: "leads.all"}, [])`;
const farmacie = selection([{ module: 'leads', params: { categories: ['Farmacia'], gaps: ['noWebsite'] } }], 'it');
const mi = milano();

async function composeWith(layoutDiagnostics: boolean | undefined) {
    const lines: { message: string; data?: Record<string, unknown> }[] = [];
    const logger = { info: (message: string, data?: Record<string, unknown>) => lines.push({ message, data }) };
    const composition = await compose({
        question: 'farmacie senza sito web',
        places: mi.places,
        quality: mi.quality,
        llm: new FakeLlm([farmacie, REJECTED, REJECTED]),
        logger,
        ...(layoutDiagnostics === undefined ? {} : { layoutDiagnostics }),
    });
    return { composition, lines };
}

describe('layout diagnostics of the operator (spec 012, US3)', () => {
    it('reads the switch: only "on" turns it on', () => {
        expect(layoutDiagnosticsOn({ REPORT_LAYOUT_DIAGNOSTICS: 'on' })).toBe(true);
        for (const value of [undefined, '', 'off', 'ON', 'true', '1']) {
            expect(layoutDiagnosticsOn({ REPORT_LAYOUT_DIAGNOSTICS: value })).toBe(false);
        }
    });

    it('with diagnostics on keeps both rejected answers with their errors', async () => {
        const { composition } = await composeWith(true);
        expect(composition.origin.layout).toBe('fallback');
        expect(composition.rejectedLayouts?.map((r) => r.attempt)).toEqual([1, 2]);
        expect(composition.rejectedLayouts?.[0]?.program).toContain(MARKER);
        expect(composition.rejectedLayouts?.[0]?.errors.some((e) => e.kind === 'function:Each')).toBe(true);
    });

    it('off by default: nothing kept', async () => {
        expect((await composeWith(undefined)).composition.rejectedLayouts).toBeUndefined();
        expect((await composeWith(false)).composition.rejectedLayouts).toBeUndefined();
    });

    it('the log has codes, places and kinds, never generated text', async () => {
        const { lines } = await composeWith(true);
        const rejected = lines.filter((l) => l.message === 'Layout rejected');
        expect(rejected).toHaveLength(2);
        expect(rejected[0]?.data?.kinds).toContain('function:Each');
        expect(JSON.stringify(lines)).not.toContain(MARKER);
    });

    it('the run saves LAYOUT_REJECTED in the key-value store only with diagnostics on', async () => {
        const script = [farmacie, REJECTED, REJECTED];
        const on = actorDeps({ llm: [...script] });
        const outcome = await runActor(
            { datasetId: 'milano', question: 'farmacie senza sito web' },
            {
                ...on.deps,
                layoutDiagnostics: true,
            },
        );
        expect(outcome.status).toBe('delivered');
        const saved = on.output.records.get(LAYOUT_REJECTED_KEY);
        expect(saved).toBeDefined();
        expect(JSON.parse(saved!.value)).toHaveLength(2);
        expect(JSON.stringify(on.output.items)).not.toContain(MARKER);
        expect(on.lines.join('\n')).not.toContain(MARKER);

        const off = actorDeps({ llm: [...script] });
        await runActor({ datasetId: 'milano', question: 'farmacie senza sito web' }, off.deps);
        expect(off.output.records.has(LAYOUT_REJECTED_KEY)).toBe(false);
    });
});
