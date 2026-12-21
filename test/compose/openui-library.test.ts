import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ALLOWED_COMPONENTS, OPENUI_SPEC } from '../../src/compose/openui/parser.js';
import { TEXT_PROPS } from '../../src/compose/openui/text-props.js';
import { buildOpenUiSpec } from '../../scripts/build-openui-spec.js';

interface PropSchema {
    type?: string | string[];
    enum?: unknown[];
    items?: PropSchema & { $ref?: string; anyOf?: unknown[] };
    $ref?: string;
    anyOf?: unknown[];
}

const defs = (OPENUI_SPEC.schema as unknown as { $defs: Record<string, { properties?: Record<string, PropSchema> }> })
    .$defs;

/** A prop that can hold a literal string shown to the reader: string without enum, array of strings, untyped. */
function holdsText(schema: PropSchema): 'text' | 'array' | undefined {
    if (schema.enum) return undefined;
    if (schema.type === 'string') return 'text';
    const untyped = (s: PropSchema) => s.type === undefined && !s.$ref && !s.anyOf && !s.enum;
    if (untyped(schema)) return 'array';
    if (schema.type === 'array' && schema.items && (schema.items.type === 'string' || untyped(schema.items)))
        return 'array';
    return undefined;
}

describe('OpenUI library (research R6, R7)', () => {
    it('matches the library regenerated from the report components', async () => {
        const committed = readFileSync(new URL('../../src/compose/openui/library.json', import.meta.url), 'utf8');
        expect(await buildOpenUiSpec()).toBe(committed);
    }, 30_000);

    it('has exactly the allowed components', () => {
        expect([...ALLOWED_COMPONENTS].sort()).toEqual(Object.keys(defs).sort());
        expect(Object.keys(TEXT_PROPS).sort()).toEqual(Object.keys(defs).sort());
    });

    it('classifies every prop that can hold a literal string', () => {
        const missing: string[] = [];
        for (const [component, def] of Object.entries(defs)) {
            const classes = TEXT_PROPS[component] ?? {};
            for (const [prop, schema] of Object.entries(def.properties ?? {})) {
                const kind = holdsText(schema);
                if (kind === undefined) continue;
                const known =
                    (kind === 'text' && (classes.text?.includes(prop) || classes.identifiers?.includes(prop))) ||
                    (kind === 'array' && classes.textArrays?.includes(prop));
                if (!known) missing.push(`${component}.${prop}`);
            }
        }
        expect(missing).toEqual([]);
    });

    it('keeps the schema of the spec 004 components; only PlaceMap (spec 005), ZoneMap (spec 007) and WeekGrid (spec 008) are added', () => {
        const before = JSON.parse(readFileSync(new URL('./fixtures/library-004.json', import.meta.url), 'utf8')) as {
            components: string[];
            schema: { $defs: Record<string, unknown> };
        };
        const withoutPlaceMap = (value: unknown): unknown => {
            if (Array.isArray(value)) return value.map(withoutPlaceMap);
            if (typeof value !== 'object' || value === null) return value;
            const entries = Object.entries(value).map(([k, v]) => [
                k,
                k === 'anyOf' && Array.isArray(v)
                    ? v
                          .filter(
                              (i) =>
                                  !['#/$defs/PlaceMap', '#/$defs/ZoneMap', '#/$defs/WeekGrid'].includes(
                                      String((i as { $ref?: string }).$ref),
                                  ),
                          )
                          .map(withoutPlaceMap)
                    : withoutPlaceMap(v),
            ]);
            return Object.fromEntries(entries);
        };
        for (const name of before.components) {
            expect(withoutPlaceMap(defs[name]), name).toEqual(before.schema.$defs[name]);
        }
        expect([...ALLOWED_COMPONENTS]).toEqual([...before.components, 'PlaceMap', 'ZoneMap', 'WeekGrid']);
        expect(defs.PlaceMap?.properties?.rows).toEqual({});
        expect((defs.ZoneMap as { required?: string[] } | undefined)?.required).toEqual(['rows', 'value']);
        expect(defs.ZoneMap?.properties).not.toHaveProperty('format');
        expect((defs.WeekGrid as { required?: string[] } | undefined)?.required).toEqual(['rows', 'value']);
        expect(defs.WeekGrid?.properties).not.toHaveProperty('format');
        expect(defs.Col?.properties).not.toHaveProperty('format');
    });
});

describe('prompt cleaned of what the report forbids (spec 012, research R1)', () => {
    it.each([
        '@Count',
        '@Each',
        '@Filter',
        '@Sort',
        '@Run',
        'Mutation',
        '$',
        'refresh',
        'mock data',
        'Ternary',
        'Arithmetic',
        'String concatenation',
        'Index access',
    ])('has no "%s"', (word) => {
        expect(OPENUI_SPEC.prompt).not.toContain(word);
    });

    it('still lists the signature of every allowed component', () => {
        for (const name of ALLOWED_COMPONENTS) expect(OPENUI_SPEC.prompt).toContain(`${name}(`);
    });

    it('its example is a valid report layout for a density run', async () => {
        const { LAYOUT_EXAMPLE } = await import('../../scripts/build-openui-spec.js');
        const { createCatalog } = await import('../../src/modules/index.js');
        const { createResultStore } = await import('../../src/modules/store.js');
        const { validateLayout } = await import('../../src/compose/layout/validate.js');
        const { milano } = await import('../modules/helpers.js');
        const catalog = createCatalog();
        const mi = milano();
        const store = createResultStore();
        catalog.run({ module: 'density', params: { categories: ['Farmacia'] } }, mi.places, mi.quality, store);
        expect(validateLayout(LAYOUT_EXAMPLE, store, catalog)).toMatchObject({ ok: true });
        expect(OPENUI_SPEC.prompt).toContain(LAYOUT_EXAMPLE);
    });

    it('fails loudly when lang-core changes a section it cleans', async () => {
        const { cleanPrompt } = await import('../../scripts/build-openui-spec.js');
        expect(() => cleanPrompt('## Syntax Rules\n1. a')).toThrow(/not found|nothing changed/);
    });
});
