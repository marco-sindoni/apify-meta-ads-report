import { describe, expect, it } from 'vitest';
import { expiredCandidates, selectExpired } from '../../actors/telemetry-cleanup/src/select.js';

const p = 'gmaps-report-telemetry';
const months = (from: [number, number], count: number) =>
    Array.from({ length: count }, (_, i) => {
        const index = from[0] * 12 + from[1] - 1 + i;
        return `${p}-${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
    });

describe('telemetry retention (spec 013 FR-011, research R4)', () => {
    it('in January keeps August–January and deletes July of the year before and older', () => {
        const names = months([2026, 5], 9); // 2026-05 … 2027-01
        expect(selectExpired(names, p, new Date('2027-01-01T02:00:00Z'))).toEqual([
            `${p}-2026-05`,
            `${p}-2026-06`,
            `${p}-2026-07`,
        ]);
    });

    it('ignores other datasets and malformed names', () => {
        const names = [`${p}-2020-01`, 'gmaps-report-fixture-milano', `${p}-2020-13`, `${p}-2020-1`, `x${p}-2020-01`];
        expect(selectExpired(names, p, new Date('2027-01-01T00:00:00Z'))).toEqual([`${p}-2020-01`]);
    });

    it('takes a custom number of months', () => {
        expect(selectExpired(months([2026, 10], 4), p, new Date('2027-01-15T00:00:00Z'), 2)).toEqual([
            `${p}-2026-10`,
            `${p}-2026-11`,
        ]);
    });

    it('returns the oldest first', () => {
        expect(selectExpired([`${p}-2025-03`, `${p}-2024-11`], p, new Date('2027-01-01T00:00:00Z'))).toEqual([
            `${p}-2024-11`,
            `${p}-2025-03`,
        ]);
    });
});

describe('cleanup candidates by name (spec 013 T035)', () => {
    it('in January 2027 tries July 2026 and the 29 months before, newest first', () => {
        const names = expiredCandidates(p, new Date('2027-01-01T02:00:00Z'));
        expect(names).toHaveLength(30);
        expect(names[0]).toBe(`${p}-2026-07`);
        expect(names[1]).toBe(`${p}-2026-06`);
        expect(names.at(-1)).toBe(`${p}-2024-02`);
    });

    it('agrees with selectExpired on which months are expired', () => {
        const now = new Date('2027-03-15T00:00:00Z');
        const all = months([2025, 1], 27);
        expect(selectExpired(all, p, now)).toEqual(all.filter((n) => expiredCandidates(p, now).includes(n)));
    });
});
