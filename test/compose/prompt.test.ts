import { describe, expect, it } from 'vitest';
import { buildLayoutContext } from '../../src/compose/layout/prompt.js';
import { createCatalog } from '../../src/modules/catalog.js';
import { createResultStore } from '../../src/modules/store.js';
import { COLLECTED_AT } from '../data/helpers.js';
import { makeAd, qualityFor } from '../modules/helpers.js';

describe('context of the layout step', () => {
    const contextOf = (texts: string[]) => {
        const ads = texts.map((text) => makeAd({ text }));
        const store = createResultStore();
        const catalog = createCatalog();
        const outcome = catalog.run({ module: 'longevity', params: {} }, ads, qualityFor(ads), store, {
            collectedAt: COLLECTED_AT,
        });
        if (outcome.status !== 'ok') throw new Error(outcome.message);
        const run = {
            runId: 'longevity',
            module: 'longevity',
            source: 'llm',
            params: { minDays: 0, topK: 10 },
        } as const;
        return buildLayoutContext('en', [run], store, catalog);
    };

    it('offers the notes only when there are some', () => {
        const keys = (texts: string[]) => contextOf(texts).dataKeys.map((k) => k.key);
        expect(keys(['One', 'Two'])).not.toContain('longevity.notes');
        expect(keys(['Same', 'Same'])).toContain('longevity.notes');
    });

    it('never shows topK, which is not the number of rows of a table', () => {
        expect(JSON.stringify(contextOf(['One', 'Two']))).not.toContain('topK');
    });
});
