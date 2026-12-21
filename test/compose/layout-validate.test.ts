import { describe, expect, it } from 'vitest';
import { COMPOSE_CONFIG } from '../../src/compose/config.js';
import { validateLayout } from '../../src/compose/layout/validate.js';
import type { LayoutError } from '../../src/compose/types.js';
import { createCatalog } from '../../src/modules/index.js';
import { createResultStore } from '../../src/modules/store.js';
import { milano } from '../modules/helpers.js';

const catalog = createCatalog();
const mi = milano();
const store = createResultStore();
catalog.run({ module: 'leads', params: { categories: ['Farmacia'], minReviews: 10 } }, mi.places, mi.quality, store);

/** The example of contracts/compose.md, with the column name fixed by spec 005 (`reviewsCount`). */
export const CONTRACT_EXAMPLE = `root = Stack([header, kpis, table])
header = CardHeader("Farmacie senza sito web", "Chi contattare per primo")
m = Query("get_report_data", {key: "leads.metrics"}, {})
kpis = Stack([k1, k2], "row", "m")
k1 = Card([TextContent("Farmacie senza sito", "small"), TextContent("{{leads.metrics.leadCount}}", "large-heavy")])
k2 = Card([TextContent("Attività analizzate", "small"), TextContent("{{leads.metrics.placesAnalyzed}}", "large-heavy")])
leads = Query("get_report_data", {key: "leads.all"}, [])
table = Card([CardHeader("Lead in ordine di priorità"), Table([Col("Attività", leads.name), Col("Punteggio", leads.score, "number"), Col("Recensioni", leads.reviewsCount, "number")])])`;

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
        const result = validateLayout(CONTRACT_EXAMPLE, store);
        expect(result).toEqual({
            ok: true,
            program: CONTRACT_EXAMPLE,
            dataKeys: ['leads.all', 'leads.metrics'],
            placeholders: ['leads.metrics.leadCount', 'leads.metrics.placesAnalyzed'],
        });
    });

    it('removes a Markdown code fence', () => {
        const result = validateLayout('```openui\n' + CONTRACT_EXAMPLE + '\n```', store);
        expect(result.ok && result.program).toBe(CONTRACT_EXAMPLE);
    });

    it('accepts a numeric param as placeholder (US2.5)', () => {
        expect(validateLayout(withText('"At least {{leads.params.minReviews}} reviews"'), store).ok).toBe(true);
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
        ['operator +', 'q.name + "x"', 'operator'],
        ['ternary', 'q.name ? "a" : "b"', 'condition'],
        ['@function', '@Count(q)', '@Count'],
        ['$variable', '$v', '$v'],
    ])('forbidden-expression: %s', (_name, expression, hint) => {
        const program = `root = Stack([a])\nq = Query("get_report_data", {key: "leads.all"}, [])\na = TextContent(${expression})`;
        const found = errors(program).filter((e) => e.code === 'forbidden-expression');
        expect(found.length).toBeGreaterThan(0);
        expect(found.map((e) => e.message).join(' ')).toContain(hint);
    });

    it('forbidden-expression: number literal (numbers come from data)', () => {
        const program =
            'root = Stack([a])\nq = Query("get_report_data", {key: "leads.byGap"}, [])\na = BarChart(q.label, [Series("Leads", [12, 3])])';
        expect(errors(program).map((e) => e.code)).toEqual(['forbidden-expression', 'forbidden-expression']);
        expect(errors(program)[0]?.message).toContain('number literals');
    });

    it('forbidden-expression: Query defaults with data values', () => {
        const program =
            'root = Stack([a])\nq = Query("get_report_data", {key: "leads.all"}, [{name: "x"}])\na = Table([Col("Name", q.name)])';
        expect(codes(program)).toEqual(['forbidden-expression']);
    });

    it('invalid-query: another tool', () => {
        const program =
            'root = Stack([a])\nq = Query("fetch_url", {key: "leads.all"}, [])\na = Table([Col("Name", q.name)])';
        expect(errors(program)).toEqual([
            expect.objectContaining({ code: 'invalid-query', message: expect.stringContaining('get_report_data') }),
        ]);
    });

    it('invalid-query: key that is not a literal', () => {
        const program =
            'root = Stack([a])\nk = Query("get_report_data", {key: "leads.notes"}, [])\nq = Query("get_report_data", {key: k.message}, [])\na = Table([Col("Name", q.name)])';
        expect(codes(program)).toContain('invalid-query');
    });

    it('unknown-data-key: lists the available keys', () => {
        const program =
            'root = Stack([a])\nq = Query("get_report_data", {key: "leads.allz"}, [])\na = Table([Col("Name", q.name)])';
        const [e] = errors(program);
        expect(e?.code).toBe('unknown-data-key');
        expect(e?.message).toContain('leads.all');
        expect(e?.message).toContain('leads.metrics.leadCount');
    });

    it('unknown-placeholder: lists the allowed placeholders', () => {
        const [e] = errors(withText('"{{leads.metrics.nope}} leads"'));
        expect(e?.code).toBe('unknown-placeholder');
        expect(e?.message).toContain('leads.metrics.leadCount');
    });

    it('non-numeric-placeholder: categories are not a number (US2.5)', () => {
        expect(codes(withText('"Leads in {{leads.params.categories}}"'))).toEqual(['non-numeric-placeholder']);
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
                'root = Stack([a])\nq = Query("get_report_data", {key: "leads.all"}, [])\na = Table([Col("Top 5", q.name)])',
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
            'b = TextContent("{{leads.metrics.nope}}")',
            'q = Query("get_report_data", {key: "leads.allz"}, [])',
            'c = Table([Col("Name", q.name)])',
        ].join('\n');
        expect(new Set(codes(program))).toEqual(new Set(['digits-in-text', 'unknown-placeholder', 'unknown-data-key']));
    });

    describe('fields and maps (spec 005, research R6)', () => {
        const program = (body: string) =>
            `root = Stack([a])\nq = Query("get_report_data", {key: "leads.all"}, [])\n${body}`;

        it('unknown-field: the contract example of spec 004 read leads.reviews', () => {
            const [e] = errors(CONTRACT_EXAMPLE.replace('leads.reviewsCount', 'leads.reviews'));
            expect(e?.code).toBe('unknown-field');
            expect(e?.message).toContain('"leads.all" has no field "reviews"');
            expect(e?.message).toContain('reviewsCount');
            expect(e?.statementId).toBe('table');
        });
        it('unknown-field: aggregates, metrics and scalars', () => {
            const agg = `root = Stack([a])\nc = Query("get_report_data", {key: "leads.byGap"}, [])\na = HorizontalBarChart(c.name, [Series("N", c.count)])`;
            expect(codes(agg)).toEqual(['unknown-field']);
            const metrics = `root = Stack([a])\nm = Query("get_report_data", {key: "leads.metrics"}, {})\na = Table([Col("N", m.leadCountz)])`;
            expect(codes(metrics)).toEqual(['unknown-field']);
            const scalar = `root = Stack([a])\nm = Query("get_report_data", {key: "leads.metrics.leadCount"}, null)\na = Table([Col("N", m.value)])`;
            expect(errors(scalar)[0]?.message).toContain('single value');
        });
        it('accepts existing fields', () => {
            expect(
                validateLayout(program('a = Table([Col("Name", q.name), Col("Reviews", q.reviewsCount)])'), store).ok,
            ).toBe(true);
        });
        it('PlaceMap on a table with lat and lng is accepted', () => {
            expect(validateLayout(program('a = PlaceMap(q, "Where")'), store).ok).toBe(true);
        });
        it('invalid-map: PlaceMap on an aggregate or a literal', () => {
            const agg = `root = Stack([a])\nc = Query("get_report_data", {key: "leads.byGap"}, [])\na = PlaceMap(c)`;
            const [e] = errors(agg);
            expect(e?.code).toBe('invalid-map');
            expect(e?.message).toContain('leads.all');
            expect(codes('root = Stack([a])\na = PlaceMap([])')).toContain('invalid-map');
        });
    });
});

describe('ZoneMap validation (spec 007, contracts/density.md)', () => {
    const zoneStore = createResultStore();
    catalog.run({ module: 'leads' }, mi.places, mi.quality, zoneStore);
    catalog.run({ module: 'density', params: { categories: ['Farmacia'] } }, mi.places, mi.quality, zoneStore);
    const zoneProgram = (key: string, call: string) =>
        `root = Stack([a])\nz = Query("get_report_data", {key: "${key}"}, [])\na = ${call}`;
    const zoneErrors = (program: string) => {
        const result = validateLayout(program, zoneStore);
        return result.ok ? [] : result.errors;
    };

    it('accepts a zone table with a numeric value column, with or without caption', () => {
        expect(zoneErrors(zoneProgram('density.ranking', 'ZoneMap(z, "score", "Zone poco servite")'))).toEqual([]);
        expect(zoneErrors(zoneProgram('density.zones', 'ZoneMap(z, "offerDensity")'))).toEqual([]);
    });

    it('refuses a table without bounds, listing the zone tables', () => {
        const [e] = zoneErrors(zoneProgram('leads.all', 'ZoneMap(z, "score")'));
        expect(e?.code).toBe('invalid-map');
        expect(e?.message).toContain('density.ranking');
        expect(e?.message).toContain('density.zones');
        expect(e?.message).not.toContain('density.placeZones');
    });

    it('refuses a value that is not a numeric column, listing the numeric ones', () => {
        for (const value of ['label', 'nope', 'lat', 'south']) {
            const [e] = zoneErrors(zoneProgram('density.ranking', `ZoneMap(z, "${value}")`));
            expect(e?.code, value).toBe('invalid-map');
            expect(e?.message).toContain('score');
            expect(e?.message).not.toMatch(/use one of:.*\bsouth\b/);
        }
    });

    it('refuses PlaceMap on a zone table and points to ZoneMap (found in the real runs: gaps drawn as places)', () => {
        for (const key of ['density.gaps', 'density.ranking', 'density.zones']) {
            const [e] = zoneErrors(zoneProgram(key, 'PlaceMap(z)'));
            expect(e?.code, key).toBe('invalid-map');
            expect(e?.message).toContain('ZoneMap');
        }
        expect(zoneErrors(zoneProgram('density.gaps', 'ZoneMap(z, "populatedNeighbors")'))).toEqual([]);
        expect(zoneErrors(zoneProgram('leads.all', 'PlaceMap(z)'))).toEqual([]);
    });

    it('refuses the internal per-place table as an unknown key', () => {
        const codesOf = zoneErrors(zoneProgram('density.placeZones', 'ZoneMap(z, "score")')).map((e) => e.code);
        expect(codesOf).toContain('unknown-data-key');
    });

    it('checks the caption like any text: digits are refused', () => {
        const codesOf = zoneErrors(zoneProgram('density.ranking', 'ZoneMap(z, "score", "Top 5 zones")')).map(
            (e) => e.code,
        );
        expect(codesOf).toContain('digits-in-text');
    });
});

describe('WeekGrid validation (spec 008, contracts/hours.md)', () => {
    const weekStore = createResultStore();
    catalog.run({ module: 'leads' }, mi.places, mi.quality, weekStore);
    catalog.run({ module: 'hours', params: { categories: ['Farmacia'] } }, mi.places, mi.quality, weekStore);
    const program = (key: string, call: string, text = '') =>
        `root = Stack([a${text ? ', t' : ''}])\nw = Query("get_report_data", {key: "${key}"}, [])\na = ${call}${text ? `\nt = TextContent(${text})` : ''}`;
    const weekErrors = (p: string) => {
        const result = validateLayout(p, weekStore);
        return result.ok ? [] : result.errors;
    };

    it('accepts the week table with a numeric value column, with or without caption', () => {
        expect(weekErrors(program('hours.week', 'WeekGrid(w, "offerShare", "Farmacie aperte")'))).toEqual([]);
        expect(weekErrors(program('hours.week', 'WeekGrid(w, "score")'))).toEqual([]);
    });

    it('refuses a table without day and hour, listing the week tables', () => {
        const [e] = weekErrors(program('hours.bands', 'WeekGrid(w, "score")'));
        expect(e?.code).toBe('invalid-chart');
        expect(e?.message).toContain('hours.week');
        expect(e?.message).not.toContain('hours.bands');
    });

    it('refuses a value that is not a numeric column, listing the numeric ones', () => {
        for (const value of ['uncovered', 'nope', 'day', 'hour']) {
            const [e] = weekErrors(program('hours.week', `WeekGrid(w, "${value}")`));
            expect(e?.code, value).toBe('invalid-chart');
            expect(e?.message).toContain('offerShare');
            expect(e?.message).not.toMatch(/use one of:.*\b(day|hour)\b/);
        }
    });

    it('accepts a time band placeholder in text, refuses digits written by the composer', () => {
        expect(
            weekErrors(
                program('hours.week', 'WeekGrid(w, "offerShare")', '"Fascia più scoperta: {{hours.metrics.topBand}}"'),
            ),
        ).toEqual([]);
        const codesOf = weekErrors(
            program('hours.week', 'WeekGrid(w, "offerShare")', '"Domenica dalle 8 alle 10"'),
        ).map((e) => e.code);
        expect(codesOf).toContain('digits-in-text');
    });

    it('refuses the internal per-place table as an unknown key', () => {
        expect(weekErrors(program('hours.placeHours', 'WeekGrid(w, "score")')).map((e) => e.code)).toContain(
            'unknown-data-key',
        );
    });
});

describe('kind of forbidden expressions (spec 012, FR-001)', () => {
    const q = 'q = Query("get_report_data", {key: "leads.all"}, [])';
    it.each([
        [
            'concatenation',
            `root = Stack([a])\na = TextContent("Found " + m.leadCount)\nm = Query("get_report_data", {key: "leads.metrics"}, {})`,
            'operator:+',
        ],
        [
            'condition',
            `root = Stack([a])\na = TextContent(m.leadCount > m.placesAnalyzed ? "x" : "y")\nm = Query("get_report_data", {key: "leads.metrics"}, {})`,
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
            `root = Stack([a])\nq = Query("get_report_data", {key: "leads.byGap"}, [])\na = BarChart(q.label, [Series("Leads", [12, 3])])`,
            'number',
        ],
        [
            'data key as identifier',
            `root = Stack([a])\na = Table([Col("Name", leads.all.name)])`,
            'member-of-non-query',
        ],
        [
            'Query defaults',
            `root = Stack([a])\nq = Query("get_report_data", {key: "leads.all"}, [{name: "x"}])\na = Table([Col("Name", q.name)])`,
            'query-defaults',
        ],
        [
            'Mutation',
            `root = Stack([a])\nr = Mutation("get_report_data", {key: "leads.all"})\na = TextContent("x")`,
            'mutation',
        ],
    ])('%s', (_name, program, kind) => {
        const found = errors(program).filter((e) => e.code === 'forbidden-expression');
        expect(found.map((e) => e.kind)).toContain(kind);
    });

    it('never carries program text in the kind', () => {
        const program = `root = Stack([a])\nm = Query("get_report_data", {key: "leads.metrics"}, {})\na = TextContent(@SECRETNAME(m))`;
        for (const e of errors(program)) expect(JSON.stringify(e.kind ?? '')).not.toContain('SECRETNAME');
    });
});
