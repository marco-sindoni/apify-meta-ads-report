import { describe, expect, it } from 'vitest';
import { compose } from '../../src/compose/index.js';
import { FakeLlm, selection } from './fake-llm.js';
import { BAD_LAYOUT } from './layouts.js';
import { curious } from '../modules/helpers.js';

/** 1,000 ads from the real rows, with unique ids. */
function thousandAds() {
    const { ads, quality } = curious('it');
    const many = Array.from({ length: 1000 }, (_, i) => ({ ...ads[i % ads.length]!, id: `ad-${i}` }));
    return { ads: many, quality: { ...quality, profile: { ...quality.profile, adCount: 1000 } } };
}

describe('speed (SC-006)', () => {
    const { ads, quality } = thousandAds();

    it('composes 1,000 ads in under 1 second with the LLM simulated (two runs, correction, fallback)', async () => {
        const llm = new FakeLlm([
            selection([{ module: 'longevity' }, { module: 'messaging' }]),
            BAD_LAYOUT,
            BAD_LAYOUT,
        ]);
        const start = performance.now();
        const composition = await compose({
            question: 'longest-running ads and their offers',
            ads,
            quality,
            llm,
            logger: { info: () => undefined },
        });
        expect(performance.now() - start).toBeLessThan(1000);
        expect(composition.runs).toHaveLength(2);
        expect(composition.origin.layout).toBe('fallback');
    });
});
