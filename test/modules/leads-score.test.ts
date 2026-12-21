import { describe, expect, it } from 'vitest';
import { runLeads } from '../../src/modules/leads/index.js';
import type { Lead } from '../../src/modules/leads/schema.js';
import { compareLeads, demand, gapComponent, leadScore } from '../../src/modules/leads/score.js';
import { fullProfile, makePlace, params } from './helpers.js';

const run = (places: Parameters<typeof runLeads>[0]) =>
    runLeads(places, params(), { profile: fullProfile() }).tables.all as Lead[];

describe('score (research R1)', () => {
    it('demand is logarithmic and capped', () => {
        expect(demand(10)).toBeCloseTo(0.35, 2);
        expect(demand(100)).toBeCloseTo(0.67, 2);
        expect(demand(1000)).toBe(1);
        expect(demand(5000)).toBe(1);
        expect(demand(0)).toBe(0);
        expect(demand(null)).toBe(0);
    });

    it('gap component saturates at 60', () => {
        expect(gapComponent([])).toBe(0);
        expect(gapComponent(['noWebsite'])).toBeCloseTo(40 / 60);
        expect(gapComponent(['noWebsite', 'lowRating'])).toBe(1);
        expect(gapComponent(['noWebsite', 'unclaimed', 'noPhone', 'noHours', 'lowRating'])).toBe(1);
    });

    it('is 0-100 and loses 15 points for a possible chain, never below 0', () => {
        expect(leadScore(5000, ['noWebsite', 'unclaimed'], false)).toBe(100);
        expect(leadScore(5000, ['noWebsite', 'unclaimed'], true)).toBe(85);
        expect(leadScore(0, ['noPhone'], false)).toBe(13);
        expect(leadScore(0, ['noPhone'], true)).toBe(0);
    });
});

describe('ordering (FR-013, SC-002)', () => {
    it('with the same gaps, 100+ reviews always rank before fewer than 10', () => {
        for (const gap of ['website', 'phone', 'hours'] as const) {
            const few = makePlace({ [gap]: null, reviewsCount: 9, name: 'A few' });
            const many = makePlace({ [gap]: null, reviewsCount: 100, name: 'Z many' });
            expect(run([few, many]).map((l) => l.id)).toEqual([many.id, few.id]);
        }
    });

    it('one gap with high demand beats all gaps with almost no demand (US1 scenario 1)', () => {
        const popular = makePlace({ website: null, reviewsCount: 1287 });
        const ghost = makePlace({ website: null, unclaimed: true, phone: null, hours: null, reviewsCount: 4 });
        expect(run([ghost, popular]).map((l) => l.id)).toEqual([popular.id, ghost.id]);
    });

    it('breaks ties by reviews, then name, then id', () => {
        const base = { score: 50, reviewsCount: 10, name: 'Same', id: 'b' };
        expect(compareLeads(base, { ...base, reviewsCount: 11 })).toBeGreaterThan(0);
        expect(compareLeads(base, { ...base, reviewsCount: null })).toBeLessThan(0);
        expect(compareLeads(base, { ...base, name: 'Alpha' })).toBeGreaterThan(0);
        expect(compareLeads(base, { ...base, id: 'a' })).toBeGreaterThan(0);
        expect(compareLeads(base, { ...base })).toBe(0);
    });

    it('assigns ranks from 1', () => {
        const leads = run([makePlace({ website: null }), makePlace({ phone: null }), makePlace()]);
        expect(leads.map((l) => l.rank)).toEqual([1, 2]);
    });
});

describe('contact channel (research R9)', () => {
    it('prefers phone, then website, else none', () => {
        const [a] = run([makePlace({ website: null })]);
        const [b] = run([makePlace({ phone: null })]);
        const [c] = run([makePlace({ phone: null, website: null })]);
        expect([a?.contact, b?.contact, c?.contact]).toEqual(['phone', 'website', 'none']);
    });
});

describe('possible chains (FR-014)', () => {
    it('marks names repeated among all places, ignoring case and spaces', () => {
        const a = makePlace({ name: "Dunkin'", website: null });
        const b = makePlace({ name: " dunkin'  " });
        const c = makePlace({ name: 'Unique', website: null });
        const leads = run([a, b, c]);
        expect(leads.find((l) => l.id === a.id)?.possibleChain).toBe(true);
        expect(leads.find((l) => l.id === c.id)?.possibleChain).toBe(false);
    });
});
