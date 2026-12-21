import { describe, expect, it } from 'vitest';
import { COMPOSE_CONFIG } from '../../src/compose/config.js';
import { moduleChoiceJsonSchema, moduleParamsJsonSchema } from '../../src/compose/select/schema.js';
import { createCatalog } from '../../src/modules/index.js';

type Node = Record<string, unknown>;

/**
 * Fields of a JSON schema as the provider counts them (009 real runs, 011 probe): every property not listed in
 * `required` of its object is optional, nested ones included; a property with `anyOf` or a list of types is a
 * union field.
 */
function countFields(node: Node): { optional: number; union: number } {
    let optional = 0;
    let union = 0;
    const visit = (n: Node) => {
        const properties = n.properties as Record<string, Node> | undefined;
        if (properties) {
            const required = new Set((n.required as string[] | undefined) ?? []);
            for (const [name, child] of Object.entries(properties)) {
                if (!required.has(name)) optional += 1;
                if (child.anyOf || Array.isArray(child.type)) union += 1;
                visit(child);
            }
        }
        if (n.items && typeof n.items === 'object') visit(n.items as Node);
        for (const alternative of (n.anyOf as Node[] | undefined) ?? []) visit(alternative);
    };
    visit(node);
    return { optional, union };
}

const catalog = createCatalog();

describe('structured-output schemas within the provider limits (spec 011, FR-005)', () => {
    it('step 1 has no optional field and lists the catalog modules as an enum', () => {
        const format = moduleChoiceJsonSchema(catalog.moduleIds());
        expect(countFields(format.schema as Node)).toEqual({ optional: 0, union: 0 });
        expect(format.schema.properties.runs.items.properties.module.enum).toEqual(catalog.moduleIds());
        expect(format.schema.properties.runs.maxItems).toBe(COMPOSE_CONFIG.MAX_RUNS);
    });

    it.each(createCatalog().moduleIds())('step 2 of %s stays within the limits', (id) => {
        const format = moduleParamsJsonSchema(id, catalog.declaration(id).paramsSchema);
        const { optional, union } = countFields(format.schema as Node);
        expect(optional).toBeLessThanOrEqual(COMPOSE_CONFIG.PROVIDER_MAX_OPTIONAL_FIELDS);
        expect(union).toBeLessThanOrEqual(COMPOSE_CONFIG.PROVIDER_MAX_UNION_FIELDS);
        expect(format.name).toBe(`${id}_params`);
    });

    it('counts like the provider: the schema of every module together is over the limit (25 optional, refused)', async () => {
        const { paramsJsonSchema } = await import('../../src/compose/select/schema.js');
        const all = paramsJsonSchema(catalog.moduleIds().map((id) => catalog.declaration(id).paramsSchema));
        // The provider counted 25 with the run name `as` next to `params` (011 probe).
        expect(countFields(all).optional + 1).toBeGreaterThan(COMPOSE_CONFIG.PROVIDER_MAX_OPTIONAL_FIELDS);
    });
});
