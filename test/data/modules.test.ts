import { describe, expect, it } from 'vitest';
import { validateAndNormalize } from '../../src/data/index.js';
import type { AcceptedResult } from '../../src/data/types.js';
import { milanoRows, newYorkRows } from './helpers.js';

function modulesOf(rows: unknown[]) {
    const result = validateAndNormalize(rows);
    if (result.status !== 'accepted') throw new Error(result.message);
    return (result as AcceptedResult).quality.modules;
}

describe('module availability (US2, FR-006/FR-007)', () => {
    it('Milano: density, leads, hours and quality available; review themes not', () => {
        const m = modulesOf(milanoRows());
        expect(m.density).toEqual({ available: true });
        expect(m.leads).toEqual({ available: true });
        expect(m.hours).toEqual({ available: true });
        expect(m.quality).toEqual({ available: true });
        expect(m.reviewThemes.available).toBe(false);
        expect(m.reviewThemes.reason).toMatch(/review texts/i);
        expect(m.reviewThemes.reason).toContain('0 of 100');
    });

    it('New York: density, leads, hours and quality available; review themes not', () => {
        const m = modulesOf(newYorkRows());
        expect(m.density).toEqual({ available: true });
        expect(m.leads).toEqual({ available: true });
        expect(m.hours).toEqual({ available: true });
        expect(m.quality).toEqual({ available: true });
        expect(m.reviewThemes.available).toBe(false);
        expect(m.reviewThemes.reason).toContain('0 of 98');
    });

    it('explore is always available, even without ratings, reviews, websites or postal codes (spec 009, R1)', () => {
        expect(modulesOf(milanoRows()).explore).toEqual({ available: true });
        expect(modulesOf(newYorkRows()).explore).toEqual({ available: true });
        const bare = newYorkRows().map((r) => ({
            ...(r as Record<string, unknown>),
            totalScore: null,
            reviewsCount: null,
            website: null,
            postalCode: null,
        }));
        expect(modulesOf(bare).explore).toEqual({ available: true });
    });

    it('one place with a review text: review themes available', () => {
        const rows = newYorkRows();
        rows[0] = { ...rows[0], reviews: [{ text: 'Great steaks, slow service.', stars: 4 }] };
        expect(modulesOf(rows).reviewThemes).toEqual({ available: true });
    });

    it('hours on fewer than half of the places: hours unavailable with coverage and threshold', () => {
        const rows = milanoRows().map((r, i) => (i < 60 ? { ...r, openingHours: [] } : r));
        const m = modulesOf(rows);
        expect(m.hours.available).toBe(false);
        expect(m.hours.reason).toContain('39%');
        expect(m.hours.reason).toContain('50%');
    });

    it('unsupported language: hours unavailable', () => {
        const m = modulesOf(milanoRows().map((r) => ({ ...r, language: 'de' })));
        expect(m.hours.available).toBe(false);
        expect(m.hours.reason).toMatch(/language/i);
        expect(m.hours.reason).toMatch(/not supported/i);
    });

    it('no place with a website: leads unavailable', () => {
        const m = modulesOf(milanoRows().map((r) => ({ ...r, website: null })));
        expect(m.leads.available).toBe(false);
        expect(m.leads.reason).toMatch(/website/i);
        expect(m.leads.reason).toContain('0 of 100');
    });

    it('reviews count on fewer than 60%: leads unavailable with coverage and threshold', () => {
        const m = modulesOf(milanoRows().map((r, i) => (i < 50 ? { ...r, reviewsCount: null } : r)));
        expect(m.leads.available).toBe(false);
        expect(m.leads.reason).toContain('50%');
        expect(m.leads.reason).toContain('60%');
    });

    it('review distribution on fewer than 60%: quality unavailable', () => {
        const m = modulesOf(milanoRows().map((r, i) => (i < 41 ? { ...r, reviewsDistribution: null } : r)));
        expect(m.quality.available).toBe(false);
        expect(m.quality.reason).toContain('59%');
        expect(m.quality.reason).toContain('60%');
    });
});
