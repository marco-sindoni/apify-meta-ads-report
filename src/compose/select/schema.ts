import { z } from 'zod';
import type { ModuleId } from '../../data/types.js';
import { COMPOSE_CONFIG } from '../config.js';

const cap = (max: number) => z.string().transform((s) => (s.length > max ? s.slice(0, max) : s));

/**
 * A whole answer in the one-step shape (modules with their settings): what the two steps of spec 011 add up
 * to, checked by `checkSelection`. Params are checked by the catalog.
 */
export const SelectionSchema = z.object({
    runs: z.array(
        z.object({
            module: z.string(),
            params: z.record(z.string(), z.unknown()).default({}),
            as: z.string().optional(),
        }),
    ),
    language: z.string().regex(/^[a-z]{2}$/, { error: 'language must be a two-letter ISO 639-1 code, e.g. "en"' }),
    uncovered: z
        .array(
            z.object({
                part: cap(COMPOSE_CONFIG.MAX_GENERATED_CHARS),
                reason: cap(COMPOSE_CONFIG.MAX_GENERATED_CHARS),
            }),
        )
        .default([]),
});
export type Selection = z.infer<typeof SelectionSchema>;

/** Answer of step 1 (spec 011, data-model.md ModuleChoice). Modules are checked against the catalog. */
export const ModuleChoiceSchema = z.object({
    runs: z.array(z.object({ module: z.string(), part: cap(COMPOSE_CONFIG.MAX_GENERATED_CHARS) })),
    language: z.string().regex(/^[a-z]{2}$/, { error: 'language must be a two-letter ISO 639-1 code, e.g. "en"' }),
    uncovered: z
        .array(
            z.object({
                part: cap(COMPOSE_CONFIG.MAX_GENERATED_CHARS),
                reason: cap(COMPOSE_CONFIG.MAX_GENERATED_CHARS),
            }),
        )
        .default([]),
});
export type ModuleChoice = z.infer<typeof ModuleChoiceSchema>;

type JsonNode = Record<string, unknown>;

/**
 * Keeps the parts of a JSON schema node that structured output needs: type, enum, description. Defaults, length
 * limits and numeric bounds are dropped: with bounds, the provider took 5–16 s to compile the explore schema at
 * the first request of a run, without them 1.5 s (011 latency probe). The catalog still checks every bound after
 * the answer, the module description sent in the messages still lists them, and a refusal gets a correction.
 */
function plainNode(node: JsonNode): JsonNode {
    const out: JsonNode = {};
    for (const key of ['type', 'enum', 'description']) {
        if (node[key] !== undefined) out[key] = node[key];
    }
    if (node.items && typeof node.items === 'object') out.items = plainNode(node.items as JsonNode);
    if (node.properties && typeof node.properties === 'object') {
        // Object settings such as a range {atLeast, below} (spec 009): closed, nothing required.
        out.properties = Object.fromEntries(
            Object.entries(node.properties as Record<string, JsonNode>).map(([k, v]) => [k, plainNode(v)]),
        );
        out.additionalProperties = false;
    }
    return out;
}

/**
 * Typed settings for structured output: every setting of the given modules, none required (spec 011 sends
 * one module per request; the 009 single schema with every module was refused by the primary model's
 * provider: 25 optional fields, limit 24). A free
 * `{ type: "object" }` came back always empty from the real model (spec 006, first real runs): structured output
 * closes objects without properties, so the model could never set categories, gaps or limits.
 */
export function paramsJsonSchema(paramsSchemas: readonly z.ZodType[]): JsonNode {
    const properties: Record<string, JsonNode> = {};
    for (const schema of paramsSchemas) {
        const json = z.toJSONSchema(schema, { io: 'input' }) as { properties?: Record<string, JsonNode> };
        for (const [name, node] of Object.entries(json.properties ?? {})) {
            const plain = plainNode(node);
            const known = properties[name];
            if (known === undefined) properties[name] = plain;
            else if (JSON.stringify(known) !== JSON.stringify(plain)) properties[name] = { anyOf: [known, plain] };
        }
    }
    return {
        type: 'object',
        description: 'Settings of the module, as in the catalog; omit a setting to use its default',
        additionalProperties: false,
        properties,
    };
}

/**
 * Step 1 of the choice (spec 011): modules only, with the part of the question each run covers, the language
 * and the uncovered parts. Every field is required, so the schema has no optional field (provider limits, R1).
 */
export function moduleChoiceJsonSchema(moduleIds: readonly ModuleId[]) {
    return {
        name: 'module_choice',
        strict: false,
        schema: {
            type: 'object',
            additionalProperties: false,
            required: ['runs', 'language', 'uncovered'],
            properties: {
                runs: {
                    type: 'array',
                    maxItems: COMPOSE_CONFIG.MAX_RUNS,
                    items: {
                        type: 'object',
                        additionalProperties: false,
                        required: ['module', 'part'],
                        properties: {
                            module: { type: 'string', enum: [...moduleIds], description: 'Module id from the catalog' },
                            part: { type: 'string', description: 'The part of the question this run answers' },
                        },
                    },
                },
                language: { type: 'string', description: 'ISO 639-1 code of the language of the question' },
                uncovered: {
                    type: 'array',
                    items: {
                        type: 'object',
                        additionalProperties: false,
                        required: ['part', 'reason'],
                        properties: { part: { type: 'string' }, reason: { type: 'string' } },
                    },
                },
            },
        },
    } as const;
}

/** Step 2 of the choice (spec 011): the settings of one module only, none required. */
export function moduleParamsJsonSchema(moduleId: ModuleId, paramsSchema: z.ZodType) {
    return { name: `${moduleId}_params`, strict: false, schema: paramsJsonSchema([paramsSchema]) };
}
