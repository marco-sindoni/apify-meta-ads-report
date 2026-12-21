import { describe, expect, it } from 'vitest';
import { compose } from '../../src/compose/index.js';
import { FakeLlm, selection } from './fake-llm.js';
import { BAD_LAYOUT } from './layouts.js';
import { milano, newYork } from '../modules/helpers.js';

/** 1,000 places from the real fixtures, with unique ids and names. */
function thousandPlaces() {
    const mi = milano();
    const base = [...mi.places, ...newYork().places];
    const places = Array.from({ length: 1000 }, (_, i) => {
        const p = base[i % base.length] as (typeof base)[number];
        return { ...p, id: `${p.id}-${i}`, name: `${p.name} ${i}` };
    });
    return { places, quality: { ...mi.quality, profile: { ...mi.quality.profile, placeCount: 1000 } } };
}

describe('speed (SC-006)', () => {
    const { places, quality } = thousandPlaces();

    it('composes 1,000 places in under 1 second with the LLM simulated (two runs, correction, fallback)', async () => {
        const llm = new FakeLlm([
            selection([
                { module: 'leads', params: { gaps: ['noWebsite'] } },
                { module: 'leads', as: 'leadsLowRating', params: { gaps: ['lowRating'] } },
            ]),
            BAD_LAYOUT,
            BAD_LAYOUT,
        ]);
        const start = performance.now();
        const composition = await compose({
            question: 'compare leads without a website and leads with a low rating',
            places,
            quality,
            llm,
            logger: { info: () => undefined },
        });
        expect(performance.now() - start).toBeLessThan(1000);
        expect(composition.runs).toHaveLength(2);
        expect(composition.origin.layout).toBe('fallback');
    });
});
