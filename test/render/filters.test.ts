import { describe, expect, it } from 'vitest';
import { pageFilters } from '../../src/render/filters.js';
import { reportLocale } from '../../src/render/format.js';
import { createCatalog } from '../../src/modules/index.js';
import { PAGE_TEXT_KEYS, PAGE_TEXTS } from '../../src/render/texts.js';

const catalog = createCatalog();
const it_ = reportLocale('it');
const en = reportLocale('en');

describe('settings used, printed under the header (009 real runs)', () => {
    it('writes explore ranges, groupings and presence filters in Italian', () => {
        const [f] = pageFilters(
            [
                {
                    runId: 'explore',
                    module: 'explore',
                    source: 'llm',
                    params: {
                        categories: ['Farmacia'],
                        reviews: { atLeast: 1000 },
                        rating: { below: 4.5 },
                        lacks: ['website'],
                        groupBy: 'postalCode',
                        order: 'desc',
                        minGroupSize: 1,
                        topK: 10,
                    },
                },
            ],
            catalog,
            it_,
        );
        expect(f?.title).toBe('Esplora i dati');
        expect(f?.items).toEqual([
            { label: 'Categorie', value: 'Farmacia' },
            { label: 'Recensioni', value: 'almeno 1.000' },
            { label: 'Voto', value: 'sotto 4,5' },
            { label: 'Senza', value: 'sito web' },
            { label: 'Raggruppate per', value: 'CAP' },
        ]);
    });

    it('writes leads and hours settings in English, defaults left out', () => {
        const [leads, hours] = pageFilters(
            [
                {
                    runId: 'leads',
                    module: 'leads',
                    source: 'llm',
                    params: { categories: [], gaps: ['noWebsite'], minReviews: 0, topK: 10 },
                },
                {
                    runId: 'hours',
                    module: 'hours',
                    source: 'llm',
                    params: { categories: [], days: [6], fromHour: 20, toHour: 24, topK: 5 },
                },
            ],
            catalog,
            en,
        );
        expect(leads?.items.map((i) => i.label)).toEqual(['Gaps']);
        expect(hours?.items).toEqual([
            { label: 'Days', value: 'Sun' },
            { label: 'From', value: '8 PM' },
        ]);
    });

    it('has the header texts in both languages', () => {
        for (const lang of ['en', 'it'] as const) {
            expect(PAGE_TEXT_KEYS).toContain('header.filters');
            expect(PAGE_TEXTS[lang]['header.filters']).toBeTruthy();
            expect(PAGE_TEXTS[lang]['header.noFilters']).toBeTruthy();
        }
    });
});
