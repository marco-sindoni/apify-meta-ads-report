import { foreignLanguage } from './text-language.js';
import { createCatalog, type Catalog } from '../../modules/catalog.js';
import type { ResultStore } from '../../modules/store.js';
import { COMPOSE_CONFIG, DATA_TOOL } from '../config.js';
import { getParser } from '../openui/parser.js';
import { isTextArrayProp, isTextProp } from '../openui/text-props.js';
import type { ExpressionKind, LayoutError, LayoutValidation } from '../types.js';
import { WEEK_GRID_COLUMNS, ZONE_BOUNDS_COLUMNS } from '../../modules/types.js';
import { availableFields, columnFormat } from './fields.js';
import { DIGIT, extractPlaceholders, stripPlaceholders } from './placeholders.js';

interface AstNode {
    k: string;
    [field: string]: unknown;
}

interface ElementNode {
    type: 'element';
    typeName: string;
    props: Record<string, unknown>;
    statementId?: string;
}

const isAst = (v: unknown): v is AstNode =>
    typeof v === 'object' && v !== null && !Array.isArray(v) && typeof (v as AstNode).k === 'string';
const isElement = (v: unknown): v is ElementNode =>
    typeof v === 'object' && v !== null && (v as ElementNode).type === 'element';

/** Removes a Markdown code fence around the program, if any. */
export function normalizeProgram(program: string): string {
    const trimmed = program.trim();
    const fenced = /^```[a-z-]*\s*\n([\s\S]*?)\n?```$/.exec(trimmed);
    return (fenced?.[1] ?? trimmed).trim();
}

let sharedCatalog: Catalog | undefined;
const defaultCatalog = () => (sharedCatalog ??= createCatalog());

function listKeys(keys: string[]): string {
    const max = COMPOSE_CONFIG.MAX_KEYS_IN_MESSAGE;
    const shown = keys.slice(0, max).join(', ');
    return keys.length > max ? `${shown}, … (${keys.length - max} more)` : shown;
}

/**
 * Validates a layout program against the reduced library and the results of the run (FR-015, research R7):
 * syntax and components, allowed expressions, Query keys (O9), placeholders, digits in text, size.
 * Collects every error, each with what is allowed (FR-016).
 */
export function validateLayout(
    rawProgram: string,
    store: ResultStore,
    catalog: Catalog = defaultCatalog(),
    options: { language?: string } = {},
): LayoutValidation {
    const program = normalizeProgram(rawProgram);
    const errors: LayoutError[] = [];
    const dataKeys = new Set<string>();
    const placeholders = new Set<string>();
    const numericKeys = new Set(store.numericKeys());
    const push = (code: LayoutError['code'], message: string, statementId?: string, kind?: ExpressionKind) =>
        errors.push({ code, message, ...(statementId ? { statementId } : {}), ...(kind ? { kind } : {}) });

    if (program.length > COMPOSE_CONFIG.MAX_PROGRAM_CHARS) {
        push('too-large', `The program is too long: keep it under ${COMPOSE_CONFIG.MAX_PROGRAM_CHARS} characters.`);
    }

    const result = getParser().parse(program);
    const { meta } = result;
    if (meta.incomplete) {
        push('truncated', 'The program is incomplete (cut off or unbalanced): write a complete, shorter program.');
    }
    if (meta.statementCount > COMPOSE_CONFIG.MAX_STATEMENTS) {
        push(
            'too-large',
            `The program has ${meta.statementCount} statements: use at most ${COMPOSE_CONFIG.MAX_STATEMENTS}.`,
        );
    }
    for (const e of meta.errors) push('parse-error', e.message, e.statementId);
    for (const name of meta.unresolved) {
        push('unresolved-reference', `"${name}" is used but never defined: define it or remove the reference.`);
    }
    if (!result.root) push('missing-root', 'The program has no root: the first line must be root = Stack([...]).');

    if (result.mutationStatements.length > 0) {
        push(
            'forbidden-expression',
            'Mutation is not allowed: the report only reads data with Query.',
            undefined,
            'mutation',
        );
    }
    if (Object.keys(result.stateDeclarations ?? {}).length > 0) {
        push('forbidden-expression', '$variables are not allowed: the report has no state.', undefined, 'variable');
    }

    // Query statements: only get_report_data with a literal, existing key (O9).
    // Internal tables (spec 007) exist in the store but are not data keys of the report.
    const usable = (key: string) => store.has(key) && availableFields(key, store, catalog) !== undefined;
    const available = store.keys().filter(usable);
    const queryKeys = new Map<string, string>();
    for (const q of result.queryStatements) {
        const tool = q.toolAST as AstNode | null;
        if (!tool || tool.k !== 'Str' || tool.v !== DATA_TOOL) {
            push('invalid-query', `Query must call "${DATA_TOOL}".`, q.statementId);
            continue;
        }
        const args = q.argsAST as AstNode | null;
        const entries = args?.k === 'Obj' ? (args.entries as [string, AstNode][]) : [];
        const key =
            entries.length === 1 && entries[0]![0] === 'key' && entries[0]![1].k === 'Str'
                ? entries[0]![1].v
                : undefined;
        if (typeof key !== 'string') {
            push(
                'invalid-query',
                `Query arguments must be exactly {key: "<data key>"} with a literal key.`,
                q.statementId,
            );
            continue;
        }
        if (usable(key)) queryKeys.set(q.statementId, key);
        if (!usable(key)) {
            push(
                'unknown-data-key',
                `Unknown data key "${key}". Available keys: ${listKeys(available)}.`,
                q.statementId,
            );
        } else dataKeys.add(key);
        const defaults = q.defaultsAST as AstNode | null;
        const emptyDefault =
            !defaults ||
            defaults.k === 'Null' ||
            (defaults.k === 'Arr' && (defaults.els as unknown[]).length === 0) ||
            (defaults.k === 'Obj' && (defaults.entries as unknown[]).length === 0);
        if (!emptyDefault) {
            push(
                'forbidden-expression',
                'Query defaults must be null, [] or {}: never write data values.',
                q.statementId,
                'query-defaults',
            );
        }
        if (q.refreshAST)
            push('forbidden-expression', 'Query refresh intervals are not allowed.', q.statementId, 'query-refresh');
    }

    // Text: placeholders must be numeric keys; no digits outside them.
    const checkText = (text: string, where: string, statementId?: string) => {
        for (const key of extractPlaceholders(text)) {
            if (!store.has(key)) {
                push(
                    'unknown-placeholder',
                    `Unknown placeholder {{${key}}} in ${where}. Allowed placeholders: ${listKeys([...numericKeys])}.`,
                    statementId,
                );
            } else if (!numericKeys.has(key)) {
                push(
                    'non-numeric-placeholder',
                    `Placeholder {{${key}}} in ${where} is not a number. Allowed placeholders: ${listKeys([...numericKeys])}.`,
                    statementId,
                );
            } else placeholders.add(key);
        }
        const foreign = options.language ? foreignLanguage(text, options.language) : undefined;
        if (foreign) {
            push(
                'wrong-language',
                // The text is not quoted (principle III); only the two language codes.
                `${where} is written in "${foreign}", not in the report language "${options.language}": write every text in "${options.language}".`,
                statementId,
            );
        }
        if (DIGIT.test(stripPlaceholders(text))) {
            push(
                'digits-in-text',
                // The text is not quoted: it may be a scraped name copied by the composer (principle III).
                `${where} contains digits: write every number, day, hour and clock time as a {{placeholder}} or in words without numbers, and never copy names with digits into text.`,
                statementId,
            );
        }
    };

    // Fields read from a Query result must exist (spec 005, research R6; first open point of spec 004).
    const checkField = (queryId: string, field: string, where: string, statementId?: string) => {
        const key = queryKeys.get(queryId);
        if (!key) return; // unknown key: already reported
        const fields = availableFields(key, store, catalog);
        if (!fields || fields.fields.includes(field)) return;
        push(
            'unknown-field',
            fields.fields.length > 0
                ? `${where}: "${key}" has no field "${field}". Available fields: ${listKeys([...fields.fields])}.`
                : `${where}: "${key}" is a single value without fields: use it in a placeholder {{${key}}} instead.`,
            statementId,
        );
    };

    const hasBounds = (fields: readonly string[]) => ZONE_BOUNDS_COLUMNS.every((c) => fields.includes(c));

    // PlaceMap needs a whole table with lat and lng (spec 005); zone tables (with bounds) go on a ZoneMap (spec 007),
    // or their centers would be drawn as places, with the places legend.
    const placeTable = (fields: ReturnType<typeof availableFields>) =>
        fields?.kind === 'table' &&
        fields.fields.includes('lat') &&
        fields.fields.includes('lng') &&
        !hasBounds(fields.fields);
    const checkMap = (element: ElementNode, statementId?: string) => {
        const rows = element.props.rows;
        const ref = isAst(rows) && rows.k === 'RuntimeRef' && rows.refType === 'query' ? String(rows.n) : undefined;
        const key = ref ? queryKeys.get(ref) : undefined;
        if (ref && !key) return; // unknown key: already reported
        const fields = key ? availableFields(key, store, catalog) : undefined;
        if (placeTable(fields)) return;
        if (key && fields?.kind === 'table' && hasBounds(fields.fields)) {
            push(
                'invalid-map',
                `${key} holds zones, not places: draw it with ZoneMap(q, "<numeric column>") instead of PlaceMap.`,
                statementId,
            );
            return;
        }
        const tables = available.filter((k) => placeTable(availableFields(k, store, catalog)));
        push(
            'invalid-map',
            `PlaceMap needs a whole table Query with lat and lng columns, e.g. PlaceMap(q) with q reading one of: ${listKeys(tables)}.`,
            statementId,
        );
    };

    // ZoneMap needs a whole table with bounds and a numeric column of it as value (spec 007).
    const checkZoneMap = (element: ElementNode, statementId?: string) => {
        const rows = element.props.rows;
        const ref = isAst(rows) && rows.k === 'RuntimeRef' && rows.refType === 'query' ? String(rows.n) : undefined;
        const key = ref ? queryKeys.get(ref) : undefined;
        if (ref && !key) return; // unknown key: already reported
        const fields = key ? availableFields(key, store, catalog) : undefined;
        if (!key || fields?.kind !== 'table' || !hasBounds(fields.fields)) {
            const tables = available.filter((k) => {
                const f = availableFields(k, store, catalog);
                return f?.kind === 'table' && hasBounds(f.fields);
            });
            push(
                'invalid-map',
                `ZoneMap needs a whole table Query with south, west, north and east columns, e.g. ZoneMap(q, "score") with q reading one of: ${listKeys(tables)}.`,
                statementId,
            );
            return;
        }
        const value = element.props.value;
        const numericValues = fields.fields.filter(
            (f) =>
                columnFormat(key, f, store, catalog) !== undefined &&
                columnFormat(key, f, store, catalog) !== 'coordinate',
        );
        if (typeof value !== 'string' || !numericValues.includes(value)) {
            push(
                'invalid-map',
                `ZoneMap value${typeof value === 'string' ? ` "${value}"` : ''} is not a numeric column of ${key}: use one of: ${listKeys(numericValues)}.`,
                statementId,
            );
        }
    };

    // WeekGrid needs a whole table with day and hour and a numeric column of it as value (spec 008).
    const hasWeek = (fields: readonly string[]) => WEEK_GRID_COLUMNS.every((c) => fields.includes(c));
    const checkWeekGrid = (element: ElementNode, statementId?: string) => {
        const rows = element.props.rows;
        const ref = isAst(rows) && rows.k === 'RuntimeRef' && rows.refType === 'query' ? String(rows.n) : undefined;
        const key = ref ? queryKeys.get(ref) : undefined;
        if (ref && !key) return; // unknown key: already reported
        const fields = key ? availableFields(key, store, catalog) : undefined;
        if (!key || fields?.kind !== 'table' || !hasWeek(fields.fields)) {
            const tables = available.filter((k) => {
                const f = availableFields(k, store, catalog);
                return f?.kind === 'table' && hasWeek(f.fields);
            });
            push(
                'invalid-chart',
                `WeekGrid needs a whole table Query with day and hour columns, e.g. WeekGrid(q, "offerShare") with q reading one of: ${listKeys(tables)}.`,
                statementId,
            );
            return;
        }
        const value = element.props.value;
        const numericValues = fields.fields.filter((f) => {
            const format = columnFormat(key, f, store, catalog);
            return format !== undefined && !['coordinate', 'weekday', 'hour', 'weekband'].includes(format);
        });
        if (typeof value !== 'string' || !numericValues.includes(value)) {
            push(
                'invalid-chart',
                `WeekGrid value${typeof value === 'string' ? ` "${value}"` : ''} is not a numeric column of ${key}: use one of: ${listKeys(numericValues)}.`,
                statementId,
            );
        }
    };

    // Expressions: only literals, components and Query data references (member access on a Query result).
    const checkAst = (node: AstNode, where: string, textMode: boolean, statementId?: string): void => {
        switch (node.k) {
            case 'Str':
                if (textMode) checkText(String(node.v), where, statementId);
                return;
            case 'Bool':
            case 'Null':
                return;
            case 'Arr':
                for (const el of node.els as AstNode[]) checkAst(el, where, textMode, statementId);
                return;
            case 'Obj':
                for (const [, v] of node.entries as [string, AstNode][]) checkAst(v, where, textMode, statementId);
                return;
            case 'Member': {
                let base: unknown = node;
                let firstField: unknown = node.field;
                while (isAst(base) && base.k === 'Member') {
                    firstField = base.field;
                    base = base.obj;
                }
                if (isAst(base) && base.k === 'RuntimeRef' && base.refType === 'query') {
                    checkField(String(base.n), String(firstField), where, statementId);
                    return;
                }
                push(
                    'forbidden-expression',
                    `${where}: only fields of a Query result are allowed (e.g. q.name).`,
                    statementId,
                    'member-of-non-query',
                );
                return;
            }
            case 'RuntimeRef':
                if (node.refType === 'query') return;
                push(
                    'forbidden-expression',
                    `${where}: reference "${String(node.n)}" is not allowed.`,
                    statementId,
                    'reference',
                );
                return;
            case 'Num':
                push(
                    'forbidden-expression',
                    `${where}: number literals are not allowed; numbers come from data.`,
                    statementId,
                    'number',
                );
                return;
            default:
                push(
                    'forbidden-expression',
                    `${where}: ${describeAst(node)} is not allowed. Use only text, components and Query data fields; no operators, conditions, @functions or $variables.`,
                    statementId,
                    expressionKind(node),
                );
        }
    };

    const visitValue = (value: unknown, component: string, prop: string, statementId?: string): void => {
        const where = `${component}.${prop}`;
        if (isElement(value)) return visitElement(value, statementId);
        if (isAst(value))
            return checkAst(value, where, isTextProp(component, prop) || isTextArrayProp(component, prop), statementId);
        if (Array.isArray(value)) {
            for (const item of value) {
                if (typeof item === 'string' && isTextArrayProp(component, prop)) checkText(item, where, statementId);
                else visitValue(item, component, prop, statementId);
            }
            return;
        }
        if (typeof value === 'string') {
            if (isTextProp(component, prop) || isTextArrayProp(component, prop)) checkText(value, where, statementId);
            return;
        }
        if (typeof value === 'number') {
            push(
                'forbidden-expression',
                `${where}: number literals are not allowed; numbers come from data.`,
                statementId,
                'number',
            );
            return;
        }
        if (typeof value === 'object' && value !== null) {
            for (const v of Object.values(value)) visitValue(v, component, prop, statementId);
        }
    };

    const visitElement = (element: ElementNode, parentStatement?: string): void => {
        const statementId = element.statementId ?? parentStatement;
        if (element.typeName === 'PlaceMap') checkMap(element, statementId);
        if (element.typeName === 'ZoneMap') checkZoneMap(element, statementId);
        if (element.typeName === 'WeekGrid') checkWeekGrid(element, statementId);
        for (const [prop, value] of Object.entries(element.props))
            visitValue(value, element.typeName, prop, statementId);
    };

    if (result.root) visitElement(result.root as unknown as ElementNode);

    if (errors.length > 0) return { ok: false, errors };
    return { ok: true, program, dataKeys: [...dataKeys].sort(), placeholders: [...placeholders].sort() };
}

/**
 * Function names of lang-core (built-ins and action steps), logged by name; any other name is `function:other`,
 * so the log never carries generated text (spec 012, research R3).
 */
const KNOWN_FUNCTIONS: ReadonlySet<string> = new Set([
    'Count',
    'Sum',
    'Avg',
    'Min',
    'Max',
    'Round',
    'Abs',
    'Floor',
    'Ceil',
    'Filter',
    'Sort',
    'Each',
    'Map',
    'First',
    'Last',
    'Slice',
    'Concat',
    'Join',
    'Len',
    'Format',
    'Run',
    'Set',
    'Reset',
    'Refresh',
    'Action',
    'ToAssistant',
    'OpenUrl',
    'Query',
    'Mutation',
]);

/** Kind of a forbidden expression node, from a closed vocabulary (data-model.md ExpressionKind). */
export function expressionKind(node: AstNode): ExpressionKind {
    switch (node.k) {
        case 'BinOp':
        case 'UnaryOp': {
            const op = String(node.op);
            return /^(?:[-+*/%!]|==|!=|>=?|<=?|&&|\|\|)$/.test(op) ? `operator:${op}` : 'operator:other';
        }
        case 'Ternary':
            return 'ternary';
        case 'Comp': {
            const name = String(node.name);
            return `function:${KNOWN_FUNCTIONS.has(name) ? name : 'other'}`;
        }
        case 'StateRef':
        case 'Assign':
            return 'variable';
        case 'Index':
            return 'index';
        case 'Num':
            return 'number';
        case 'Ref':
        case 'RuntimeRef':
            return 'reference';
        case 'Member':
            return 'member-of-non-query';
        default:
            return 'reference';
    }
}

function describeAst(node: AstNode): string {
    switch (node.k) {
        case 'BinOp':
            return `the operator "${String(node.op)}"`;
        case 'Ternary':
            return 'a condition (? :)';
        case 'Comp':
            return `the function @${String(node.name)}`;
        case 'StateRef':
            return `the variable ${String(node.n)}`;
        case 'Index':
            return 'an index access ([...])';
        default:
            return `the expression "${node.k}"`;
    }
}
