import type { Ad } from '../data/types.js';
import type { ModuleContext } from './types.js';

/** Collection moment of a run: the context's, or the latest start date of the ads (deterministic in tests). */
export function collectedAt(ads: readonly Ad[], ctx: ModuleContext): string {
    if (ctx.collectedAt) return ctx.collectedAt;
    const latest = ads.reduce((m, a) => (a.startDate > m ? a.startDate : m), '1970-01-01');
    return `${latest}T00:00:00.000Z`;
}
