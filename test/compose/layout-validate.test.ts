import { describe, expect, it } from 'vitest';
import { COMPOSE_CONFIG } from '../../src/compose/config.js';
import { validateLayout } from '../../src/compose/layout/validate.js';
import type { LayoutError } from '../../src/compose/types.js';
import { createCatalog } from '../../src/modules/index.js';
import { createResultStore } from '../../src/modules/store.js';
import { curious } from '../modules/helpers.js';

const catalog = createCatalog();
const mi = curious('it');
const store = createResultStore();
catalog.run({ module: 'longevity', params: { advertisers: ['Gymshark'], minDays: 10 } }, mi.ads, mi.quality, store);

const EXAMPLE = `root = Stack([header, kpis, table])
header = CardHeader("Annunci longevi", "Quelli su cui continuano a investire")
m = Query("get_report_data", {key: "longevity.metrics"}, {})
kpis = Stack([k1, k2], "row", "m")
k1 = Card([TextContent("Annunci in corso", "small"), TextContent("{{longevity.metrics.activeAds}}", "large-heavy")])
k2 = Card([TextContent("Il più lungo, giorni", "small"), TextContent("{{longevity.metrics.longestDays}}", "large-heavy")])
ads = Query("get_report_data", {key: "longevity.ads"}, [])
table = Card([CardHeader("Gli annunci"), Table([Col("Pagina", ads.advertiser), Col("Giorni", ads.daysRunning, "number"), Col("Versioni", ads.versions, "number")])])`;

/** A one-card program around `body` (a TextContent argument or a full statement list). */
const withText = (text: string) => `root = Stack([a])\na = TextContent(${text})`;

function errors(program: string): LayoutError[] {
    const result = validateLayout(program, store);
    if (result.ok) throw new Error('expected errors');
    return result.errors;
}

const codes = (program: string) => errors(program).map((e) => e.code);

describe('validateLayout (FR-015, research R7)', () => {
    it('accepts the contract example and lists data keys and placeholders (US2.1)', () => {
        const result = validateLayout(EXAMPLE, store);
        expect(result).toEqual({
            ok: true,
            program: EXAMPLE,
            dataKeys: ['longevity.ads', 'longevity.metrics'],
            placeholders: ['longevity.metrics.activeAds', 'longevity.metrics.longestDays'],
        });
    });

    it('removes a Markdown code fence', () => {
        const result = validateLayout('```openui\n' + EXAMPLE + '\n```', store);
        expect(result.ok && result.program).toBe(EXAMPLE);
    });

    it('accepts a numeric param as placeholder (US2.5)', () => {
        expect(validateLayout(withText('"At least {{longevity.params.minDays}} reviews"'), store).ok).toBe(true);
    });

    it('truncated: an answer cut off', () => {
        expect(codes('root = Stack([a])\na = TextContent("Leads found')).toContain('truncated');
    });

    it('parse-error: unknown component, with the allowed components', () => {
        const [e] = errors('root = Stack([a])\na = Chart("x")');
        expect(e).toMatchObject({ code: 'parse-error', statementId: 'a' });
        expect(e?.message).toContain('Available components');
    });

    it('parse-error: missing required field, with the signature', () => {
        const [e] = errors('root = Stack([a])\na = Card()');
        expect(e).toMatchObject({ code: 'parse-error' });
        expect(e?.message).toContain('signature: Card(');
    });

    it('unresolved-reference', () => {
        expect(errors('root = Stack([a, b])\na = TextContent("Leads")')).toEqual([
            expect.objectContaining({ code: 'unresolved-reference', message: expect.stringContaining('"b"') }),
        ]);
    });

    it('missing-root', () => {
        expect(codes('a = TextContent("Leads")')).toContain('missing-root');
    });

    it.each([
        ['operator +', 'q.advertiser + "x"', 'operator'],
        ['ternary', 'q.advertiser ? "a" : "b"', 'condition'],
        ['@function', '@Count(q)', '@Count'],
        ['$variable', '$v', '$v'],
    ])('forbidden-expression: %s', (_name, expression, hint) => {
        const program = `root = Stack([a])\nq = Query("get_report_data", {key: "longevity.ads"}, [])\na = TextContent(${expression})`;
        const found = errors(program).filter((e) => e.code === 'forbidden-expression');
        expect(found.length).toBeGreaterThan(0);
        expect(found.map((e) => e.message).join(' ')).toContain(hint);
    });

    it('forbidden-expression: number literal (numbers come from data)', () => {
        const program =
            'root = Stack([a])\nq = Query("get_report_data", {key: "longevity.byAdvertiser"}, [])\na = BarChart(q.advertiser, [Series("Leads", [12, 3])])';
        expect(errors(program).map((e) => e.code)).toEqual(['forbidden-expression', 'forbidden-expression']);
        expect(errors(program)[0]?.message).toContain('number literals');
    });

    it('forbidden-expression: Query defaults with data values', () => {
        const program =
            'root = Stack([a])\nq = Query("get_report_data", {key: "longevity.ads"}, [{name: "x"}])\na = Table([Col("Name", q.advertiser)])';
        expect(codes(program)).toEqual(['forbidden-expression']);
    });

    it('invalid-query: another tool', () => {
        const program =
            'root = Stack([a])\nq = Query("fetch_url", {key: "longevity.ads"}, [])\na = Table([Col("Name", q.advertiser)])';
        expect(errors(program)).toEqual([
            expect.objectContaining({ code: 'invalid-query', message: expect.stringContaining('get_report_data') }),
        ]);
    });

    it('invalid-query: key that is not a literal', () => {
        const program =
            'root = Stack([a])\nk = Query("get_report_data", {key: "longevity.notes"}, [])\nq = Query("get_report_data", {key: k.message}, [])\na = Table([Col("Name", q.advertiser)])';
        expect(codes(program)).toContain('invalid-query');
    });

    it('unknown-data-key: lists the available keys', () => {
        const program =
            'root = Stack([a])\nq = Query("get_report_data", {key: "longevity.adz"}, [])\na = Table([Col("Name", q.advertiser)])';
        const [e] = errors(program);
        expect(e?.code).toBe('unknown-data-key');
        expect(e?.message).toContain('longevity.ads');
        expect(e?.message).toContain('longevity.metrics.activeAds');
    });

    it('unknown-placeholder: lists the allowed placeholders', () => {
        const [e] = errors(withText('"{{longevity.metrics.nope}} leads"'));
        expect(e?.code).toBe('unknown-placeholder');
        expect(e?.message).toContain('longevity.metrics.activeAds');
    });

    it('non-numeric-placeholder: categories are not a number (US2.5)', () => {
        expect(codes(withText('"Leads in {{longevity.params.advertisers}}"'))).toEqual(['non-numeric-placeholder']);
    });

    it('digits-in-text: numbers written by the composer (SC-001)', () => {
        const [e] = errors(withText('"40 attività su 100"'));
        expect(e?.code).toBe('digits-in-text');
        expect(e?.message).toContain('{{placeholder}}');
    });

    it('digits-in-text: any script and any free-text prop', () => {
        expect(codes(withText('"٣ leads"'))).toEqual(['digits-in-text']);
        expect(codes('root = Stack([a])\na = CardHeader("Top 5")')).toEqual(['digits-in-text']);
        expect(
            codes(
                'root = Stack([a])\nq = Query("get_report_data", {key: "longevity.ads"}, [])\na = Table([Col("Top 5", q.advertiser)])',
            ),
        ).toEqual(['digits-in-text']);
    });

    it('enum props are not text', () => {
        expect(validateLayout('root = Stack([a], "column", "2xl")\na = TextContent("Leads")', store).ok).toBe(true);
    });

    it('too-large: more than MAX_STATEMENTS statements', () => {
        const items = Array.from({ length: COMPOSE_CONFIG.MAX_STATEMENTS + 1 }, (_, i) => `t${'x'.repeat(i + 1)}`);
        const program = [`root = Stack([${items.join(', ')}])`, ...items.map((id) => `${id} = Separator()`)].join('\n');
        expect(codes(program)).toContain('too-large');
    });

    it('too-large: longer than MAX_PROGRAM_CHARS', () => {
        const text = 'word '.repeat(COMPOSE_CONFIG.MAX_PROGRAM_CHARS / 4);
        expect(codes(withText(JSON.stringify(text)))).toContain('too-large');
    });

    it('collects every error of one answer together (FR-016)', () => {
        const program = [
            'root = Stack([a, b, c])',
            'a = TextContent("Top 5")',
            'b = TextContent("{{longevity.metrics.nope}}")',
            'q = Query("get_report_data", {key: "longevity.adz"}, [])',
            'c = Table([Col("Name", q.advertiser)])',
        ].join('\n');
        expect(new Set(codes(program))).toEqual(new Set(['digits-in-text', 'unknown-placeholder', 'unknown-data-key']));
    });

    describe('fields (spec 005, research R6)', () => {
        const program = (body: string) =>
            `root = Stack([a])\nq = Query("get_report_data", {key: "longevity.ads"}, [])\n${body}`;

        it('unknown-field: the contract example of spec 004 read leads.reviews', () => {
            const [e] = errors(EXAMPLE.replace('ads.versions', 'ads.version'));
            expect(e?.code).toBe('unknown-field');
            expect(e?.message).toContain('"longevity.ads" has no field "version"');
            expect(e?.message).toContain('versions');
            expect(e?.statementId).toBe('table');
        });
        it('unknown-field: aggregates, metrics and scalars', () => {
            const agg = `root = Stack([a])\nc = Query("get_report_data", {key: "longevity.byAdvertiser"}, [])\na = HorizontalBarChart(c.label, [Series("N", c.activeAds)])`;
            expect(codes(agg)).toEqual(['unknown-field']);
            const metrics = `root = Stack([a])\nm = Query("get_report_data", {key: "longevity.metrics"}, {})\na = Table([Col("N", m.activeAdz)])`;
            expect(codes(metrics)).toEqual(['unknown-field']);
            const scalar = `root = Stack([a])\nm = Query("get_report_data", {key: "longevity.metrics.activeAds"}, null)\na = Table([Col("N", m.value)])`;
            expect(errors(scalar)[0]?.message).toContain('single value');
        });
        it('accepts existing fields', () => {
            expect(
                validateLayout(program('a = Table([Col("Name", q.advertiser), Col("Reviews", q.versions)])'), store).ok,
            ).toBe(true);
        });
    });
});

describe('kind of forbidden expressions (spec 012, FR-001)', () => {
    const q = 'q = Query("get_report_data", {key: "longevity.ads"}, [])';
    it.each([
        [
            'concatenation',
            `root = Stack([a])\na = TextContent("Found " + m.activeAds)\nm = Query("get_report_data", {key: "longevity.metrics"}, {})`,
            'operator:+',
        ],
        [
            'condition',
            `root = Stack([a])\na = TextContent(m.activeAds > m.longestDays ? "x" : "y")\nm = Query("get_report_data", {key: "longevity.metrics"}, {})`,
            'ternary',
        ],
        [
            'known function',
            `root = Stack([a])\n${q}\na = Table([Col("Name", @Each(q, "item", item.name))])`,
            'function:Each',
        ],
        ['index', `root = Stack([a])\n${q}\na = Table([Col("Name", q[0])])`, 'index'],
        [
            'number',
            `root = Stack([a])\nq = Query("get_report_data", {key: "longevity.byAdvertiser"}, [])\na = BarChart(q.advertiser, [Series("Leads", [12, 3])])`,
            'number',
        ],
        [
            'data key as identifier',
            `root = Stack([a])\na = Table([Col("Name", longevity.ads.text)])`,
            'member-of-non-query',
        ],
        [
            'Query defaults',
            `root = Stack([a])\nq = Query("get_report_data", {key: "longevity.ads"}, [{name: "x"}])\na = Table([Col("Name", q.advertiser)])`,
            'query-defaults',
        ],
        [
            'Mutation',
            `root = Stack([a])\nr = Mutation("get_report_data", {key: "longevity.ads"})\na = TextContent("x")`,
            'mutation',
        ],
    ])('%s', (_name, program, kind) => {
        const found = errors(program).filter((e) => e.code === 'forbidden-expression');
        expect(found.map((e) => e.kind)).toContain(kind);
    });

    it('never carries program text in the kind', () => {
        const program = `root = Stack([a])\nm = Query("get_report_data", {key: "longevity.metrics"}, {})\na = TextContent(@SECRETNAME(m))`;
        for (const e of errors(program)) expect(JSON.stringify(e.kind ?? '')).not.toContain('SECRETNAME');
    });
});
