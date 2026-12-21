import { validateAndNormalize } from '../../src/data/index.js';
import type { AcceptedResult, Ad, Language, QualityReport } from '../../src/data/types.js';
import { createCatalog } from '../../src/modules/catalog.js';
import { createResultStore } from '../../src/modules/store.js';
import type { AggregateRow, ModuleResult, RunContext } from '../../src/modules/types.js';
import { COLLECTED_AT, curiousRows, officialRows } from '../data/helpers.js';

export function accepted(rows: unknown[], language: Language = 'en', maxAds = 1000): AcceptedResult {
    const result = validateAndNormalize(rows, { language, collectedAt: COLLECTED_AT, maxAds });
    if (result.status !== 'accepted') throw new Error(`fixture rejected: ${result.message}`);
    return result;
}

export const curious = (language: Language = 'en'): AcceptedResult => accepted(curiousRows(), language);
export const official = (language: Language = 'en'): AcceptedResult => accepted(officialRows(), language);

let counter = 0;

/** A plain running image ad started 40 days before COLLECTED_AT; override what the test needs. */
export function makeAd(overrides: Partial<Ad> = {}): Ad {
    counter += 1;
    const advertiserName = overrides.advertiserName ?? 'Acme';
    return {
        id: `ad-${String(counter).padStart(4, '0')}`,
        libraryUrl: `https://www.facebook.com/ads/library/?id=${counter}`,
        advertiserId: `page-${advertiserName}`,
        advertiserName,
        advertiserCategory: null,
        igFollowers: null,
        pageLikes: null,
        startDate: '2026-11-11',
        endDate: null,
        active: true,
        daysRunning: 40,
        platforms: ['facebook', 'instagram'],
        format: 'image',
        text: `Comfortable shoes for every day, model ${counter}`,
        title: null,
        cta: 'Shop now',
        ctaType: 'SHOP_NOW',
        landingDomain: 'acme.example',
        landingUrl: 'https://acme.example/',
        versions: 1,
        euReach: null,
        reachCountries: [],
        ageGenderReach: [],
        brandedPartner: null,
        offers: [],
        angles: [],
        inputUrl: null,
        ...overrides,
    };
}

/** A quality report with every module available, for synthetic ads. */
export function qualityFor(ads: readonly Ad[], language: Language = 'en'): QualityReport {
    const { quality } = curious(language);
    return {
        ...quality,
        rowsRead: ads.length,
        rowsValid: ads.length,
        profile: { ...quality.profile, adCount: ads.length },
        excluded: { political: 0, errors: 0, duplicates: 0 },
        notFoundSources: [],
    };
}

/** Runs one module through the catalog (settings and result checked) and returns its result. */
export function runModule(
    module: string,
    ads: readonly Ad[],
    params: object = {},
    context: RunContext = { collectedAt: COLLECTED_AT },
): Pick<ModuleResult, 'tables' | 'metrics' | 'notes' | 'selection' | 'aggregates'> {
    const store = createResultStore();
    const catalog = createCatalog();
    const outcome = catalog.run({ module, params }, ads, qualityFor(ads), store, context);
    if (outcome.status !== 'ok') throw new Error(outcome.message);
    const pkg = store.composerPackage(outcome.runId);
    const tables = Object.fromEntries(
        catalog.declaration(module).tables.map((t) => [t.name, store.get(`${module}.${t.name}`) as unknown[]]),
    );
    const aggregates = Object.fromEntries(
        catalog.declaration(module).aggregates.map((a) => [a, store.get(`${module}.${a}`) as AggregateRow[]]),
    );
    return { tables, metrics: pkg.metrics, notes: pkg.notes, selection: pkg.selection, aggregates };
}
