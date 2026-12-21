import { describe, expect, it } from 'vitest';
import { deliverReport, RunSummarySchema } from '../../src/output/index.js';
import { runActor, runPipeline } from '../../src/pipeline.js';
import { createFakeGateway } from '../acquire/fake-gateway.js';
import { selection } from '../compose/fake-llm.js';
import { BAD_LAYOUT, EXPLORE_GROUPS_LAYOUT, GOOD_LAYOUT, GOOD_LAYOUT_EN } from '../compose/layouts.js';
import { curiousRows, officialRows } from '../data/helpers.js';
import { actorDeps } from './fakes.js';

const longevity = selection([{ module: 'longevity' }]);
const groups = selection([{ module: 'explore', params: { formats: ['video'], groupBy: 'offer' } }]);

describe('whole run on the real fixtures', () => {
    it.each([
        ['LLM layout, Italian', 'curious', 'it', 'annunci più longevi', [longevity, GOOD_LAYOUT], 'llm'],
        ['LLM layout, English', 'curious', 'en', 'longest-running ads', [longevity, GOOD_LAYOUT_EN], 'llm'],
        ['rejected layout', 'curious', 'it', 'annunci più longevi', [longevity, BAD_LAYOUT, BAD_LAYOUT], 'fallback'],
        ['explore groups', 'curious', 'en', 'video ads by offer', [groups, EXPLORE_GROUPS_LAYOUT], 'llm'],
        [
            'no question',
            'curious',
            'it',
            undefined,
            [{ error: 'http' as const }, { error: 'http' as const }],
            'fallback',
        ],
        [
            'official scraper',
            'official',
            'en',
            undefined,
            [{ error: 'http' as const }, { error: 'http' as const }],
            'fallback',
        ],
    ] as const)(
        '%s: three outputs, language, events 1 + n',
        async (_name, datasetId, language, question, script, origin) => {
            const { deps, output, charger } = actorDeps({ llm: [...script] });
            const input = { datasetId, reportLanguage: language, ...(question ? { question } : {}) };
            const outcome = await runActor(input, deps);
            if (outcome.status !== 'delivered') throw new Error(outcome.message);
            const summary = RunSummarySchema.parse(output.items[0]);
            expect(summary.layout).toBe(origin);
            expect(summary.language).toBe(language);
            const html = output.records.get('report.html')?.value ?? '';
            expect(html).toContain(`<html lang="${language}"`);
            const ads = JSON.parse(output.records.get('ads.json')?.value ?? '{}').ads as unknown[];
            expect(ads).toHaveLength(datasetId === 'curious' ? 120 : 20);
            expect(charger.total('report')).toBe(1);
            expect(charger.total('ad-analyzed')).toBe(ads.length);
        },
    );

    it('pages: reports the private one and names the advertisers', async () => {
        const { deps, output } = actorDeps();
        deps.gateway = createFakeGateway({ scraperRows: curiousRows().slice(0, 61) });
        const advertisers = ['https://www.facebook.com/Gymshark', 'https://www.facebook.com/allbirds'];
        const outcome = await runActor({ advertisers }, deps);
        if (outcome.status !== 'delivered') throw new Error(outcome.message);
        expect(outcome.summary.source).toEqual({ kind: 'advertisers', urls: advertisers });
        expect(outcome.summary.pagesNotFound).toEqual(['https://www.facebook.com/allbirds']);
        expect(outcome.summary.adsAnalyzed).toBe(50);
        expect(output.records.get('report.html')?.value).toContain('Gymshark');
    });

    it('leaves unavailable modules out of the standard report', async () => {
        const { deps } = actorDeps({ datasets: { official: officialRows() } });
        const outcome = await runActor({ datasetId: 'official' }, deps);
        if (outcome.status !== 'delivered') throw new Error(outcome.message);
        expect(outcome.summary.modules.map((m) => m.module)).toEqual([
            'advertisers',
            'longevity',
            'calendar',
            'messaging',
        ]);
    });

    it('charges only the report when no module can run', async () => {
        const reference = await runPipeline({ datasetId: 'curious' }, actorDeps().deps);
        if (reference.status !== 'rendered') throw new Error('not rendered');
        const { output, charger, deps } = actorDeps();
        const noRuns = { ...reference, composition: { ...reference.composition, runs: [] } };
        await deliverReport(noRuns, { output, charger, logger: deps.logger, runId: 'run1' });
        expect(charger.total('report')).toBe(1);
        expect(charger.total('ad-analyzed')).toBe(0);
    });

    it('logs the codes of a rejected layout, never its text', async () => {
        const { deps, lines } = actorDeps({ llm: [longevity, BAD_LAYOUT, BAD_LAYOUT] });
        await runActor({ datasetId: 'curious', question: 'longest-running ads' }, deps);
        expect(lines.filter((l) => l === 'info Layout rejected')).toHaveLength(2);
        expect(lines.join('\n')).not.toContain('987654');
    });
});
