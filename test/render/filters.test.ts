import { describe, expect, it } from 'vitest';
import type { ExecutedRun } from '../../src/compose/types.js';
import { createCatalog, MVP_MODULES } from '../../src/modules/index.js';
import { describeParams } from '../../src/modules/describe.js';
import { pageFilters } from '../../src/render/filters.js';
import { reportLocale } from '../../src/render/format.js';

const catalog = createCatalog();
const run = (module: ExecutedRun['module'], params: object): ExecutedRun => ({
    runId: module,
    module,
    source: 'llm',
    params: params as ExecutedRun['params'],
});

describe('settings used, printed under the header', () => {
    const explore = run('explore', {
        advertisers: ['Gymshark'],
        status: 'running',
        formats: ['video', 'carousel'],
        offers: ['freeShipping'],
        startedFrom: '2026-10-01',
        minDays: 1500,
        groupBy: 'offer',
        sortBy: 'daysRunning',
        topK: 5,
    });

    it('writes them in Italian, codes translated, defaults and topK left out', () => {
        const [f] = pageFilters([explore], catalog, reportLocale('it'));
        expect(f?.items).toEqual([
            { label: 'Inserzionisti', value: 'Gymshark' },
            { label: 'Stato', value: 'ancora in corso' },
            { label: 'Formati', value: 'Video, Carosello' },
            { label: 'Offerte', value: 'Spedizione gratuita' },
            { label: 'Avviati dal', value: '1 ott 2026' },
            { label: 'In corso da almeno', value: '1.500 giorni' },
            { label: 'Raggruppati per', value: 'offerta' },
        ]);
    });

    it('cuts long lists and counts the rest', () => {
        const names = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
        const [f] = pageFilters([run('longevity', { advertisers: names })], catalog, reportLocale('it'));
        expect(f?.items).toEqual([{ label: 'Inserzionisti', value: 'A, B, C, D, E, F… (+2)' }]);
    });

    it('writes them in English', () => {
        const [f] = pageFilters([explore], catalog, reportLocale('en'));
        expect(f?.title).toBe('Explore: filter, group, sort');
        expect(f?.items).toContainEqual({ label: 'Formats', value: 'Video, Carousel' });
        expect(f?.items).toContainEqual({ label: 'Running for at least', value: '1,500 days' });
    });

    it('has a label in both languages for every setting of every module', () => {
        for (const language of ['it', 'en']) {
            for (const m of MVP_MODULES) {
                const names = Object.keys(describeParams(m.paramsSchema)).filter((n) => n !== 'topK');
                const params = Object.fromEntries(names.map((n) => [n, 'zzz']));
                const [f] = pageFilters([run(m.id, params)], catalog, reportLocale(language));
                expect(f?.items, m.id).toHaveLength(names.length);
                for (const item of f!.items) expect(names, `${language} ${m.id}`).not.toContain(item.label);
            }
        }
    });
});
