import { describe, expect, it } from 'vitest';
import { runActor, runPipeline } from '../../src/pipeline.js';
import { RunSummarySchema } from '../../src/output/index.js';
import { selection } from '../compose/fake-llm.js';
import { BAD_LAYOUT, EXPLORE_GROUPS_LAYOUT, EXPLORE_LIST_LAYOUT, GOOD_LAYOUT } from '../compose/layouts.js';
import { actorDeps } from './fakes.js';

const cases = [
    [
        'milano, LLM layout',
        'milano',
        'farmacie senza sito web',
        [selection([{ module: 'leads', params: { categories: ['Farmacia'] } }], 'it'), GOOD_LAYOUT],
    ],
    [
        'milano, fallback layout',
        'milano',
        'farmacie senza sito web',
        [selection([{ module: 'leads' }], 'it'), BAD_LAYOUT, BAD_LAYOUT],
    ],
    ['new york, no question', 'ny', undefined, [{ error: 'http' as const }, { error: 'http' as const }]],
    [
        'new york, LLM layout',
        'ny',
        'pizza places',
        [selection([{ module: 'leads', params: { categories: ['Pizza restaurant'] } }]), GOOD_LAYOUT],
    ],
] as const;

describe('whole run on the real fixtures (SC-001, SC-002)', () => {
    it.each(cases)(
        '%s: three outputs, page identical to stage 7, events 1 + n',
        async (_name, datasetId, question, script) => {
            const input = { datasetId, ...(question ? { question } : {}) };
            const reference = await runPipeline(input, actorDeps({ llm: [...script] }).deps);
            const { deps, output, charger, lines } = actorDeps({ llm: [...script] });
            const outcome = await runActor(input, deps);
            if (outcome.status !== 'delivered' || reference.status !== 'rendered') throw new Error('not delivered');
            expect(output.records.get('report.html')?.value).toBe(reference.report.html);
            expect(RunSummarySchema.safeParse(output.items[0]).success).toBe(true);
            expect(JSON.parse(output.records.get('places.json')?.value ?? '{}').places).toHaveLength(
                reference.places.length,
            );
            expect(charger.total('report')).toBe(1);
            expect(charger.total('place-analyzed')).toBe(reference.places.length);
            expect(
                lines.some((l) =>
                    /^info Run output saved: report \d+ bytes, places\.json \d+ bytes, summary \d+ bytes\.$/.test(l),
                ),
            ).toBe(true);
            expect(Object.keys(outcome.timings).sort()).toEqual([
                'acquire',
                'compose',
                'deliver',
                'input',
                'render',
                'validate',
            ]);
        },
    );

    it('charges only the report when no module can run (FR-013)', async () => {
        const { deliverReport } = await import('../../src/output/index.js');
        const reference = await runPipeline({ datasetId: 'ny' }, actorDeps().deps);
        if (reference.status !== 'rendered') throw new Error('not rendered');
        const { output, charger, deps } = actorDeps();
        const noRuns = { ...reference, composition: { ...reference.composition, runs: [] } };
        const outcome = await deliverReport(noRuns, { output, charger, logger: deps.logger, runId: 'run1' });
        expect(outcome.status).toBe('delivered');
        expect(charger.total('report')).toBe(1);
        expect(charger.total('place-analyzed')).toBe(0);
    });
});

describe('layout rejections are logged with codes only (first real runs)', () => {
    it('logs the error codes of both rejected attempts, not the program', async () => {
        const { deps, lines } = actorDeps({
            llm: [selection([{ module: 'leads' }], 'it'), BAD_LAYOUT, BAD_LAYOUT],
        });
        const outcome = await runActor({ datasetId: 'milano', question: 'farmacie senza sito web' }, deps);
        expect(outcome.status).toBe('delivered');
        expect(lines.filter((l) => l === 'info Layout rejected')).toHaveLength(2);
        expect(lines.join('\n')).not.toContain('Le 987654 migliori farmacie');
    });
});

describe('whole run with explore (spec 009, US5)', () => {
    const groupsChoice = selection(
        [{ module: 'explore', params: { categories: ['Farmacia'], groupBy: 'postalCode' } }],
        'it',
    );
    const listChoice = selection([
        { module: 'explore', params: { groupBy: 'none', reviews: { atLeast: 1000 }, rating: { below: 4.5 } } },
    ]);

    it.each([
        [
            'milano grouped, LLM layout',
            'milano',
            'quante farmacie ci sono per CAP?',
            [groupsChoice, EXPLORE_GROUPS_LAYOUT],
            'llm',
        ],
        [
            'milano grouped, fallback',
            'milano',
            'quante farmacie ci sono per CAP?',
            [groupsChoice, BAD_LAYOUT, BAD_LAYOUT],
            'fallback',
        ],
        [
            'new york list, LLM layout',
            'ny',
            'Restaurants with 1,000+ reviews and a rating below 4.5',
            [listChoice, EXPLORE_LIST_LAYOUT],
            'llm',
        ],
        [
            'new york list, fallback',
            'ny',
            'Restaurants with 1,000+ reviews and a rating below 4.5',
            [listChoice, BAD_LAYOUT, BAD_LAYOUT],
            'fallback',
        ],
    ] as const)('%s: report, summary, places.json, events', async (_name, datasetId, question, script, origin) => {
        const { deps, output, charger } = actorDeps({ llm: [...script] });
        const outcome = await runActor({ datasetId, question }, deps);
        if (outcome.status !== 'delivered') throw new Error('not delivered');
        const reference = await runPipeline({ datasetId, question }, actorDeps({ llm: [...script] }).deps);
        if (reference.status !== 'rendered') throw new Error('not rendered');
        expect(reference.composition.runs.map((r) => r.module)).toEqual(['explore']);
        expect(reference.composition.origin.layout).toBe(origin);

        const summary = RunSummarySchema.parse(output.items[0]);
        expect(summary.keyFindings.map((k) => k.metric)).toEqual([
            'matchedPlaces',
            'matchedShare',
            'avgRating',
            'groupCount',
        ]);
        const grouped = datasetId === 'milano';
        const top = summary.topRows.find((t) => t.table === (grouped ? 'groups' : 'places'));
        expect(top?.rows.length).toBeGreaterThan(0);
        expect(Object.keys(top?.rows[0] ?? {})).toEqual(
            grouped ? ['rank', 'label', 'count', 'avgRating'] : ['rank', 'name', 'category', 'rating', 'reviewsCount'],
        );
        expect(Buffer.byteLength(JSON.stringify(summary))).toBeLessThan(20_000);

        const detail = JSON.parse(output.records.get('places.json')?.value ?? '{}') as {
            places: { results: Record<string, { matched?: boolean; rank?: number | null }> }[];
        };
        expect(detail.places.every((p) => typeof p.results.explore?.matched === 'boolean')).toBe(true);
        expect(detail.places.filter((p) => p.results.explore?.matched)).toHaveLength(grouped ? 50 : 10);

        expect(charger.total('report')).toBe(1);
        expect(charger.total('place-analyzed')).toBe(reference.places.length);
    });
});
