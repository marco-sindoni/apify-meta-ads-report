import { describe, expect, it } from 'vitest';
import { findGaps, splitEvaluable } from '../../src/modules/leads/gaps.js';
import { runLeads } from '../../src/modules/leads/index.js';
import { GAP_CODES } from '../../src/modules/leads/params.js';
import type { Lead } from '../../src/modules/leads/schema.js';
import { fullProfile, makePlace, params } from './helpers.js';

const ALL = [...GAP_CODES];
const codes = (place: Parameters<typeof findGaps>[0]) => findGaps(place, ALL).map((g) => g.code);

describe('gap rules (FR-010, data-model.md GapCode)', () => {
    it('a complete place has no gaps and is not a lead', () => {
        const place = makePlace();
        expect(codes(place)).toEqual([]);
        expect(runLeads([place], params(), { profile: fullProfile() }).tables.all).toEqual([]);
    });

    it('detects each gap on its own', () => {
        expect(codes(makePlace({ website: null }))).toEqual(['noWebsite']);
        expect(codes(makePlace({ unclaimed: true }))).toEqual(['unclaimed']);
        expect(codes(makePlace({ phone: null }))).toEqual(['noPhone']);
        expect(codes(makePlace({ hours: null }))).toEqual(['noHours']);
        expect(codes(makePlace({ rating: 3.4, reviewsCount: 124 }))).toEqual(['lowRating']);
    });

    it('lowRating needs at least 20 reviews and a rating below 4.0', () => {
        expect(codes(makePlace({ rating: 3.4, reviewsCount: 3 }))).toEqual([]);
        expect(codes(makePlace({ rating: 3.4, reviewsCount: 20 }))).toEqual(['lowRating']);
        expect(codes(makePlace({ rating: 4.0, reviewsCount: 500 }))).toEqual([]);
        expect(codes(makePlace({ rating: null, reviewsCount: 500 }))).toEqual([]);
        expect(codes(makePlace({ rating: 2.0, reviewsCount: null }))).toEqual([]);
    });

    it('unclaimed null is not a gap', () => {
        expect(codes(makePlace({ unclaimed: null }))).toEqual([]);
    });

    it('hours with unknown days are not noHours', () => {
        const hours = Array.from({ length: 7 }, () => ({ status: 'unknown' as const, raw: '??' }));
        expect(codes(makePlace({ hours }))).toEqual([]);
    });

    it('orders gaps by weight and carries labels and values (data-model.md Gap)', () => {
        const gaps = findGaps(
            makePlace({ website: null, phone: null, hours: null, unclaimed: true, rating: 3.4, reviewsCount: 124 }),
            ALL,
        );
        expect(gaps.map((g) => g.code)).toEqual(['noWebsite', 'unclaimed', 'lowRating', 'noPhone', 'noHours']);
        expect(gaps[0]).toEqual({ code: 'noWebsite', label: 'No website' });
        expect(gaps[2]).toEqual({
            code: 'lowRating',
            label: 'Low rating with many reviews',
            values: { rating: 3.4, reviewsCount: 124 },
        });
    });
});

describe('gaps that cannot be evaluated (FR-022)', () => {
    it('skips a gap whose field has zero coverage', () => {
        const split = splitEvaluable(ALL, fullProfile({ unclaimed: 0 }));
        expect(split.notEvaluable).toEqual(['unclaimed']);
        expect(split.evaluable).not.toContain('unclaimed');
    });

    it('notes it and never counts it', () => {
        const place = makePlace({ unclaimed: true });
        const result = runLeads([place], params(), { profile: fullProfile({ unclaimed: 0 }) });
        expect(result.tables.all).toEqual([]);
        expect(result.notes.map((n) => n.code)).toContain('gap-not-evaluable');
        expect(result.notes.find((n) => n.code === 'gap-not-evaluable')?.message).toMatch(/unclaimed/);
    });

    it('a lead keeps the evaluable gaps', () => {
        const place = makePlace({ unclaimed: true, website: null });
        const [lead] = runLeads([place], params(), { profile: fullProfile({ unclaimed: 0 }) }).tables.all as Lead[];
        expect(lead?.gaps.map((g) => g.code)).toEqual(['noWebsite']);
    });
});
