import { describe, expect, it } from 'vitest';
import { createCatalog, createResultStore } from '../../src/modules/index.js';
import { COMPOSER_TOKEN_CAP, estimateTokens } from '../../src/modules/tokens.js';
import { COLLECTED_AT } from '../data/helpers.js';
import { manyAds } from '../render/helpers.js';

describe('size and speed of every module on 1,000 ads', () => {
    const data = manyAds(1000);
    const catalog = createCatalog();

    it.each(catalog.moduleIds())('%s: under 1 second, composer package under the cap with topK 25', (module) => {
        const store = createResultStore();
        const start = performance.now();
        const outcome = catalog.run({ module, params: { topK: 25 } }, data.ads, data.quality, store, {
            collectedAt: COLLECTED_AT,
        });
        expect(performance.now() - start).toBeLessThan(1000);
        expect(outcome.status).toBe('ok');
        const pkg = store.composerPackage(module);
        expect(pkg).not.toHaveProperty('tables');
        expect(estimateTokens(pkg)).toBeLessThanOrEqual(COMPOSER_TOKEN_CAP);
    });
});
