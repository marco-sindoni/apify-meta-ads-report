import { describe, expect, it } from 'vitest';
import { createResultStore } from '../../src/modules/store.js';
import { reportLocale } from '../../src/render/format.js';
import { annotateColumns, prepareProgram, pruneProgram, replacePlaceholders } from '../../src/render/program.js';
import { curious } from '../modules/helpers.js';
import { catalog, RICH_LAYOUT_IT } from './helpers.js';

const mi = curious();
const store = createResultStore();
catalog.run({ module: 'longevity', params: { minDays: 10 } }, mi.ads, mi.quality, store);
const it_ = reportLocale('it');
catalog.run({ module: 'messaging' }, mi.ads, mi.quality, store);

describe('pruneProgram (FR-006, second open point of spec 004)', () => {
    it('removes statements the root does not reach, repeatedly, and keeps the order', () => {
        const program = [
            'root = Stack([a])',
            'a = TextContent("kept")',
            'orphan = Card([inner])',
            'inner = TextContent("only used by orphan")',
            'q = Query("get_report_data", {key: "longevity.ads"}, [])',
            'unusedTable = Table([Col("Name", q.name)])',
        ].join('\n');
        const result = pruneProgram(program);
        expect(result.program).toBe('root = Stack([a])\na = TextContent("kept")');
        expect(result.pruned).toEqual(expect.arrayContaining(['orphan', 'inner', 'unusedTable', 'q']));
    });
    it('leaves a program without orphans unchanged', () => {
        expect(pruneProgram(RICH_LAYOUT_IT).program).toBe(RICH_LAYOUT_IT);
    });
});

describe('replacePlaceholders (FR-011, FR-014, research R2)', () => {
    it('formats by declared format and locale', () => {
        const p = prepareProgram(
            'root = Stack([a])\na = TextContent("{{longevity.metrics.activeAds}} annunci, {{longevity.metrics.over90Share}}, min {{longevity.params.minDays}}")',
            store,
            catalog,
            it_,
        );
        const count = store.get('longevity.metrics.activeAds') as number;
        expect(p.program).toContain(`TextContent("${count} annunci, `);
        expect(p.program).toMatch(/\d+\s?% , min 10|\d+\s?%, min 10/);
        expect(p.program).not.toContain('{{');
        expect(p.missingPlaceholders).toEqual([]);
    });
    it('uses the thousands separator of the language', () => {
        const resolve = () => '1.250';
        expect(replacePlaceholders('a("{{x}}")', resolve).program).toBe('a("1.250")');
    });
    it('shows a dash for missing or non-numeric values and lists them', () => {
        const result = replacePlaceholders('a("{{x}} and {{y}}")', (k) => (k === 'x' ? '3' : undefined));
        expect(result.program).toBe('a("3 and —")');
        expect(result.missing).toEqual(['y']);
    });
});

describe('annotateColumns (research R3)', () => {
    const formats: Record<string, string> = { versions: 'count', share: 'percent' };
    const annotate = (program: string) => annotateColumns(program, (_q, field) => formats[field]);
    it('adds the format to numeric columns, keeping the type', () => {
        expect(annotate('t = Table([Col("Versions", q.versions), Col("Share", q.share, "number")])')).toBe(
            't = Table([Col("Versions", q.versions, "number", "count"), Col("Share", q.share, "number", "percent")])',
        );
    });
    it('leaves text columns and string literals alone', () => {
        const program = 't = Table([Col("Name", q.name)])\nx = TextContent("Col(\\"a\\", q.versions)")';
        expect(annotate(program)).toBe(program);
    });
    it('handles escaped quotes in labels', () => {
        expect(annotate('Col("A \\"b\\"", q.share)')).toBe('Col("A \\"b\\"", q.share, "number", "percent")');
    });
});

describe('prepareProgram (data-model.md PreparedProgram)', () => {
    it('collects sorted data keys and adds the formats on the rich layout', () => {
        const p = prepareProgram(RICH_LAYOUT_IT, store, catalog, it_);
        expect(p.dataKeys).toEqual(['messaging.angles', 'messaging.examples', 'messaging.offers']);
        expect(p.program).toContain('Col("Giorni", ads.daysRunning, "number", "count")');
        expect(p.program).toContain('Col("Copertura", ads.euReach, "number", "count")');
        expect(p.program).toContain('Col("Inserzionista", ads.advertiser)');
        expect(p.prunedStatements).toEqual([]);
        expect(p.missingPlaceholders).toEqual([]);
    });
});
