import type { DatasetProfile, ModuleId, Place, QualityReport } from '../data/types.js';
import { describeParams, summarizeParams, type ParamDescription } from './describe.js';
import { densityModule } from './density/index.js';
import { exploreModule } from './explore/index.js';
import { hoursModule } from './hours/index.js';
import { leadsModule } from './leads/index.js';
import type { ResultStore } from './store.js';
import {
    COMPLETE_COLLECTION,
    RUN_ID_PATTERN,
    WEEK_GRID_COLUMNS,
    ZONE_BOUNDS_COLUMNS,
    type CollectionInfo,
    type RegisteredModule,
    type RunRefusal,
    type RunRequest,
    type TableDeclaration,
} from './types.js';

/** Modules of the MVP catalog (specs 003, 007, 008, 009). */
export const MVP_MODULES: readonly RegisteredModule[] = [leadsModule, densityModule, hoursModule, exploreModule];

export interface ModuleDescription {
    id: ModuleId;
    title: string;
    description: string;
    questions: readonly string[];
    available: boolean;
    reason?: string;
    params: Record<string, ParamDescription>;
    tables: { key: string; columns: string[] }[];
    aggregates: string[];
    metrics: Record<string, string>;
}

/** The only view of the catalog that reaches the LLM: no rows, no scraped text (FR-004). */
export interface CatalogDescription {
    dataset: Pick<DatasetProfile, 'language' | 'placeCount' | 'coverage'>;
    modules: ModuleDescription[];
}

export interface Catalog {
    moduleIds(): ModuleId[];
    /** Declaration of a registered module (spec 004: fallback layout, layout context). Throws if unknown. */
    declaration(id: string): RegisteredModule;
    describe(quality: QualityReport): CatalogDescription;
    check(request: RunRequest, quality: QualityReport, store: ResultStore): RunRefusal | undefined;
    run(
        request: RunRequest,
        places: readonly Place[],
        quality: QualityReport,
        store: ResultStore,
        collection?: CollectionInfo,
    ): { status: 'ok'; runId: string } | RunRefusal;
}

const refuse = (code: RunRefusal['code'], message: string): RunRefusal => ({ status: 'refused', code, message });

const round2 = (x: number) => Math.round(x * 100) / 100;

/** `zoneValue` (spec 007) and `weekValue` (spec 008): a numeric declared column on a table with the needed columns. */
function checkValueColumn(
    definition: RegisteredModule,
    table: TableDeclaration,
    key: 'zoneValue' | 'weekValue',
    needed: readonly string[],
): void {
    const name = table[key];
    if (name === undefined) return;
    const value = table.columns.find((c) => c.name === name);
    if (value?.format === undefined) {
        throw new Error(`Module "${definition.id}", table "${table.name}": ${key} must be a numeric declared column`);
    }
    const columns = new Set(table.columns.map((c) => c.name));
    const missing = needed.filter((c) => !columns.has(c));
    if (missing.length > 0) {
        throw new Error(`Module "${definition.id}", table "${table.name}": ${key} needs columns ${missing.join(', ')}`);
    }
}

/** Checks the spec 006 table declarations: summary, place key and place columns must be declared columns. */
export function checkTableDeclarations(definition: RegisteredModule): void {
    for (const table of definition.tables) {
        const columns = new Set(table.columns.map((c) => c.name));
        const unknown = [
            ...(table.summaryColumns ?? []),
            ...(table.placeColumns ?? []),
            ...(table.placeKey !== undefined ? [table.placeKey] : []),
        ].filter((name) => !columns.has(name));
        if (unknown.length > 0) {
            throw new Error(
                `Module "${definition.id}", table "${table.name}": undeclared columns ${unknown.join(', ')}`,
            );
        }
        if (table.placeColumns !== undefined && table.placeKey === undefined) {
            throw new Error(`Module "${definition.id}", table "${table.name}": placeColumns needs placeKey`);
        }
        checkValueColumn(definition, table, 'zoneValue', ZONE_BOUNDS_COLUMNS);
        checkValueColumn(definition, table, 'weekValue', WEEK_GRID_COLUMNS);
    }
}

export function createCatalog(definitions: readonly RegisteredModule[] = MVP_MODULES): Catalog {
    definitions.forEach(checkTableDeclarations);
    const byId = new Map(definitions.map((d) => [d.id as string, d]));

    /** Checks a request; returns the refusal or what is needed to run it (FR-006). */
    function prepare(
        request: RunRequest,
        quality: QualityReport,
        store: ResultStore,
    ): RunRefusal | { definition: RegisteredModule; runId: string; params: unknown } {
        const definition = byId.get(request.module);
        if (!definition) {
            return refuse(
                'unknown-module',
                `Unknown module "${request.module}". Modules in the catalog: ${[...byId.keys()].join(', ')}.`,
            );
        }
        const status = quality.modules[definition.id];
        if (!status?.available) {
            return refuse(
                'module-unavailable',
                `Module "${definition.id}" cannot run on this dataset: ${status?.reason ?? 'not available.'}`,
            );
        }
        if (request.as !== undefined && !RUN_ID_PATTERN.test(request.as)) {
            return refuse(
                'invalid-run-id',
                `Invalid run name "${request.as}": use a letter followed by up to 31 letters or digits, starting lower case.`,
            );
        }
        const runId = request.as ?? definition.id;
        if (store.hasRun(runId)) {
            return refuse(
                'duplicate-run-id',
                `A run named "${runId}" already exists: give this run a different name with "as" (e.g. "${definition.id}2").`,
            );
        }
        const parsed = definition.paramsSchema.safeParse(request.params ?? {});
        if (!parsed.success) {
            const issues = parsed.error.issues
                .map((i) => (i.path.length > 0 ? `${i.path.join('.')}: ${i.message}` : i.message))
                .join('; ');
            return refuse(
                'invalid-params',
                `Invalid settings for module "${definition.id}": ${issues}. Allowed settings: ${summarizeParams(definition.paramsSchema)}.`,
            );
        }
        return { definition, runId, params: parsed.data };
    }

    return {
        moduleIds: () => definitions.map((d) => d.id),

        declaration(id) {
            const definition = byId.get(id);
            if (!definition) throw new Error(`Unknown module "${id}"`);
            return definition;
        },

        describe(quality) {
            const { language, placeCount, coverage } = quality.profile;
            return {
                dataset: {
                    language,
                    placeCount,
                    coverage: Object.fromEntries(
                        Object.entries(coverage).map(([k, v]) => [k, round2(v)]),
                    ) as DatasetProfile['coverage'],
                },
                modules: definitions.map((d) => {
                    const status = quality.modules[d.id];
                    const available = status?.available ?? false;
                    return {
                        id: d.id,
                        title: d.title,
                        description: d.description,
                        questions: d.questions,
                        available,
                        ...(available ? {} : { reason: status?.reason ?? 'Not available.' }),
                        params: describeParams(d.paramsSchema),
                        tables: d.tables
                            .filter((t) => !t.internal)
                            .map((t) => ({
                                key: `${d.id}.${t.name}`,
                                columns: t.columns.map((c) => c.name),
                            })),
                        aggregates: d.aggregates.map((a) => `${d.id}.${a}`),
                        metrics: Object.fromEntries(d.metrics.map((m) => [m.name, m.description])),
                    };
                }),
            };
        },

        check(request, quality, store) {
            const prepared = prepare(request, quality, store);
            return 'status' in prepared ? prepared : undefined;
        },

        run(request, places, quality, store, collection = COMPLETE_COLLECTION) {
            const prepared = prepare(request, quality, store);
            if ('status' in prepared) return prepared;
            const { definition, runId, params } = prepared;
            const result = definition.run(places, params, { profile: quality.profile, collection });
            // A result that breaks its declared schema is a bug, not a user error (FR-007).
            definition.resultSchema.parse(result);
            store.add(runId, definition.id, result, params as Record<string, unknown>);
            return { status: 'ok', runId };
        },
    };
}
