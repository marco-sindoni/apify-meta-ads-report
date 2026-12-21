import { describe, expect, it } from 'vitest';
import { buildAdsDetail, type AdsDetail } from '../../src/output/details.js';
import { runActor, runPipeline } from '../../src/pipeline.js';
import { actorDeps } from './fakes.js';

describe('ads.json', () => {
    it('has one entry per analyzed ad, with its results in each analysis', async () => {
        const { deps, output } = actorDeps();
        await runActor({ datasetId: 'curious' }, deps);
        const detail = JSON.parse(output.records.get('ads.json')?.value ?? '{}') as AdsDetail;
        expect(detail.formatVersion).toBe(1);
        expect(detail.ads).toHaveLength(120);
        expect(detail.counts).toMatchObject({ analyzed: 120, rowsRead: 121, scraperErrors: 1, political: 0 });
        // One ad per text: the repeats have no rank of their own.
        const listed = detail.ads.filter((a) => a.results['longevity.ads']);
        expect(listed.length).toBeGreaterThan(5);
        for (const a of listed) {
            expect(a.active).toBe(true);
            expect(a.results['longevity.ads']).toEqual({ rank: expect.any(Number), daysRunning: a.daysRunning });
        }
        expect(detail.ads[0]).not.toHaveProperty('inputUrl');
    });

    it('drops the reach breakdowns over the size cap and keeps every ad', async () => {
        const r = await runPipeline({ datasetId: 'curious' }, actorDeps().deps);
        if (r.status !== 'rendered') throw new Error('not rendered');
        expect(buildAdsDetail({ ...r }).trimmed).toBe(false);
        const small = buildAdsDetail({ ...r, maxBytes: 1000 });
        expect(small.trimmed).toBe(true);
        expect(small.detail.ads).toHaveLength(120);
        expect(small.detail.ads.every((a) => a.ageGenderReach.length === 0)).toBe(true);
    });
});
