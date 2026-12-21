import { describe, expect, it } from 'vitest';
import { acquire } from '../../src/acquire/index.js';
import { capPerSource } from '../../src/acquire/search.js';
import type { AcquisitionResult, SearchRequest } from '../../src/acquire/types.js';
import { curiousRows } from '../data/helpers.js';
import { createFakeGateway } from './fake-gateway.js';

const GYMSHARK = 'https://www.facebook.com/Gymshark';
const search = (overrides: Partial<SearchRequest> = {}): SearchRequest => ({
    mode: 'search',
    sources: { kind: 'advertisers', urls: [GYMSHARK] },
    perSource: 60,
    maxAds: 60,
    activeStatus: 'active',
    ...overrides,
});
const gymsharkRows = () => curiousRows().slice(0, 60);

function failed(result: AcquisitionResult) {
    if (result.status !== 'failed') throw new Error(`expected a failure, got ${result.status}`);
    return result;
}

describe('acquire – search mode', () => {
    it('starts the scraper once, passes its spending limit and returns the rows unchanged', async () => {
        const rows = gymsharkRows();
        const gateway = createFakeGateway({ scraperRows: rows });
        const result = await acquire(search({ maxTotalChargeUsd: 0.07 }), gateway);
        expect(gateway.calls.runScraper).toHaveLength(1);
        expect(gateway.calls.runScraper[0]).toMatchObject({ maxTotalChargeUsd: 0.07, input: { count: 60 } });
        expect(result.status === 'acquired' && result.rows).toEqual(rows);
    });

    it('keeps at most the limit per page and every error row when the scraper returns more', () => {
        const rows = [
            ...Array.from({ length: 40 }, () => ({ url: 'a' })),
            ...Array.from({ length: 5 }, () => ({ url: 'b' })),
            { url: 'c', error: 'Page is private' },
        ];
        const kept = capPerSource(rows, 20) as { url: string }[];
        expect(kept.filter((r) => r.url === 'a')).toHaveLength(20);
        expect(kept.filter((r) => r.url === 'b')).toHaveLength(5);
        expect(kept.filter((r) => r.url === 'c')).toHaveLength(1);
    });

    it('reports a search without results, for pages and for a keyword', async () => {
        const pages = failed(await acquire(search(), createFakeGateway({ scraperRows: [] })));
        expect(pages.reason).toBe('no-results');
        expect(pages.message).toContain('public Facebook pages');
        const keyword = search({ sources: { kind: 'keyword', keyword: 'zzz', country: 'IT' } });
        expect(failed(await acquire(keyword, createFakeGateway({ scraperRows: [] }))).message).toContain('"zzz" in IT');
    });

    it.each(['FAILED', 'TIMED-OUT', 'ABORTED'])(
        'fails with the run ID and status when the scraper ends %s',
        async (status) => {
            const gateway = createFakeGateway({ scraperRows: [], scraperStatus: status });
            const result = failed(await acquire(search(), gateway));
            expect(result.reason).toBe('scraper-failed');
            expect(result.details).toEqual({ runId: 'scraper-run', status });
            expect(result.message).toContain(status);
        },
    );

    it('fails when the platform refuses to start the scraper', async () => {
        const gateway = createFakeGateway({ scraperStartError: new Error('Not enough credit') });
        const result = failed(await acquire(search(), gateway));
        expect(result.reason).toBe('scraper-start-failed');
        expect(result.message).toContain('Not enough credit');
    });

    it.each([
        [undefined, 900],
        [3600, 900],
        [600, 480],
        [180, 60],
    ])('with %s seconds left gives the scraper %i seconds', async (secondsLeft, timeoutSecs) => {
        const gateway = createFakeGateway({ scraperRows: gymsharkRows(), secondsLeft });
        await acquire(search(), gateway);
        expect(gateway.calls.runScraper[0]?.timeoutSecs).toBe(timeoutSecs);
    });

    it('does not start the scraper when too little time is left', async () => {
        const gateway = createFakeGateway({ scraperRows: gymsharkRows(), secondsLeft: 179 });
        const result = failed(await acquire(search(), gateway));
        expect(result.reason).toBe('insufficient-time');
        expect(gateway.calls.runScraper).toHaveLength(0);
    });
});
