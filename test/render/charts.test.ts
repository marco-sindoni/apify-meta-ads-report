import { describe, expect, it } from 'vitest';
import { groupCategories, MAX_BARS, MAX_SLICES } from '../../src/render/browser/components/chart-data.js';

const other = (n: number) => `Other (${n})`;

describe('groupCategories (research R4, FR-019)', () => {
    it('sorts one series by value and merges the rest into Other', () => {
        const labels = Array.from({ length: 38 }, (_, i) => `c${i}`);
        const values = labels.map((_, i) => i + 1); // c37 is the largest
        const g = groupCategories(labels, [{ category: 'Places', values }], MAX_BARS, other);
        expect(g.labels).toHaveLength(MAX_BARS);
        expect(g.labels[0]).toBe('c37');
        expect(g.labels.at(-1)).toBe('Other (24)');
        expect(g.otherCount).toBe(24);
        const total = values.reduce((a, b) => a + b, 0);
        expect(g.series[0]!.values.reduce((a, b) => a! + b!, 0)).toBe(total);
    });
    it('keeps small charts as they are, sorted', () => {
        const g = groupCategories(['a', 'b', 'c'], [{ category: 'x', values: [1, 3, 2] }], MAX_BARS, other);
        expect(g).toEqual({ labels: ['b', 'c', 'a'], series: [{ category: 'x', values: [3, 2, 1] }], otherCount: 0 });
    });
    it('cuts pies to seven slices including Other', () => {
        const labels = Array.from({ length: 10 }, (_, i) => `s${i}`);
        const g = groupCategories(labels, [{ category: '', values: labels.map(() => 1) }], MAX_SLICES, other);
        expect(g.labels).toHaveLength(MAX_SLICES);
        expect(g.labels.at(-1)).toBe('Other (4)');
    });
    it('keeps the order of several series and sums the rest per series', () => {
        const labels = Array.from({ length: 20 }, (_, i) => `c${i}`);
        const a = labels.map(() => 1);
        const b = labels.map(() => 2);
        const g = groupCategories(
            labels,
            [
                { category: 'a', values: a },
                { category: 'b', values: b },
            ],
            MAX_BARS,
            other,
        );
        expect(g.labels.slice(0, 3)).toEqual(['c0', 'c1', 'c2']);
        expect(g.series[0]!.values.at(-1)).toBe(6);
        expect(g.series[1]!.values.at(-1)).toBe(12);
    });
    it('treats non-numbers as missing', () => {
        const g = groupCategories(['a', 'b'], [{ category: 'x', values: [null, 2] }], MAX_BARS, other);
        expect(g.series[0]!.values).toEqual([2, null]);
    });
});
