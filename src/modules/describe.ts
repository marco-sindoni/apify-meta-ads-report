import { z } from 'zod';

/** Compact description of one setting for the composer (research R5). */
export interface ParamDescription {
    type: string;
    enum?: readonly unknown[];
    min?: number;
    max?: number;
    default?: unknown;
    description?: string;
    /** Fields of an object setting, e.g. a range {atLeast, below} (spec 009). */
    fields?: Record<string, ParamDescription>;
}

interface JsonSchemaNode {
    type?: string;
    enum?: unknown[];
    items?: JsonSchemaNode;
    minimum?: number;
    maximum?: number;
    minItems?: number;
    maxItems?: number;
    default?: unknown;
    description?: string;
    properties?: Record<string, JsonSchemaNode>;
}

/** Reduces a module's params schema to type, enum, min, max, default and description for each setting. */
export function describeParams(schema: z.ZodType): Record<string, ParamDescription> {
    return describeProperties(z.toJSONSchema(schema, { io: 'input' }) as JsonSchemaNode);
}

function describeProperties(json: JsonSchemaNode): Record<string, ParamDescription> {
    const out: Record<string, ParamDescription> = {};
    for (const [name, node] of Object.entries(json.properties ?? {})) {
        const isArray = node.type === 'array';
        const item = isArray ? (node.items ?? {}) : node;
        const d: ParamDescription = { type: isArray ? `${item.type ?? 'unknown'}[]` : (node.type ?? 'unknown') };
        if (item.enum) d.enum = item.enum;
        const min = isArray ? node.minItems : node.minimum;
        const max = isArray ? node.maxItems : node.maximum;
        if (min !== undefined) d.min = min;
        if (max !== undefined) d.max = max;
        if (node.default !== undefined) d.default = node.default;
        if (node.description) d.description = node.description;
        if (node.type === 'object' && node.properties) d.fields = describeProperties(node);
        out[name] = d;
    }
    return out;
}

/** One line per setting, for refusal messages: `topK (integer, 1-25, default 10)`. */
export function summarizeParams(schema: z.ZodType): string {
    return Object.entries(describeParams(schema))
        .map(([name, d]) => {
            const parts = [d.type];
            if (d.enum) parts.push(`one of ${d.enum.join('|')}`);
            if (d.min !== undefined || d.max !== undefined) parts.push(`${d.min ?? ''}-${d.max ?? ''}`);
            if (d.default !== undefined) parts.push(`default ${JSON.stringify(d.default)}`);
            if (d.fields) {
                const fields = Object.entries(d.fields).map(
                    ([f, fd]) => `${f} ${fd.type} ${fd.min ?? ''}-${fd.max ?? ''}`,
                );
                parts.push(`{${fields.join(', ')}}`);
            }
            return `${name} (${parts.join(', ')})`;
        })
        .join('; ');
}
