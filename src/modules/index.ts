// Public API of the module catalog (contracts/modules.md).
export {
    createCatalog,
    MVP_MODULES,
    type Catalog,
    type CatalogDescription,
    type ModuleDescription,
} from './catalog.js';
export { createResultStore, type ComposerPackage, type ResultStore } from './store.js';
export { runDefaultModules, type DefaultRunSummary } from './defaults.js';
export { estimateTokens, CATALOG_TOKEN_CAP } from './tokens.js';
export { COMPOSER_TOKEN_CAP } from './leads/config.js';
export { leadsModule, runLeads } from './leads/index.js';
export { densityModule, runDensity } from './density/index.js';
export { DensityParamsSchema, type DensityParams } from './density/params.js';
export { hoursModule, runHours } from './hours/index.js';
export { HoursParamsSchema, type HoursParams } from './hours/params.js';
export { exploreModule, runExplore } from './explore/index.js';
export { ExploreParamsSchema, type ExploreParams } from './explore/params.js';
export { LeadsParamsSchema, GAP_CODES, type GapCode, type LeadsParams } from './leads/params.js';
export type { Lead, LeadSelectionRow, Gap } from './leads/schema.js';
export * from './types.js';
