/** renderReport: from the composition to the self-contained document (contracts/render.md). */
import { buildFallbackLayout } from '../compose/layout/fallback.js';
import { note } from '../compose/notes.js';
import type { Composition, UserNote } from '../compose/types.js';
import type { Catalog } from '../modules/catalog.js';
import { assembleDocument, type AppCode } from './document.js';
import { collectData } from './embed.js';
import { formatNumber, reportLocale } from './format.js';
import { prepareBasemap } from './map/basemap.js';
import { prepareProgram } from './program.js';
import { moduleTitle, pageFilters } from './filters.js';
import { fillText, NOTE_TEXTS, PAGE_TEXTS } from './texts.js';
import {
    BASEMAP_NOTED_REASONS,
    type Basemap,
    type MapDeps,
    type PageConfig,
    type PageNote,
    type PreparedProgram,
    type RenderedReport,
    type ReportLocale,
    type RunMetadata,
} from './types.js';
import { noteBaseMessage } from '../compose/notes.js';

export interface RenderLogger {
    info(message: string, data?: Record<string, unknown>): void;
    warning(message: string, data?: Record<string, unknown>): void;
}

export interface RenderDeps {
    catalog: Catalog;
    map?: MapDeps;
    logger: RenderLogger;
    /** Tests only: page code to embed instead of dist/report-app.*. */
    app?: AppCode;
}

function pageNotes(notes: readonly UserNote[], locale: ReportLocale, catalog: Catalog): PageNote[] {
    return notes.map((n) => {
        const base = noteBaseMessage(n.code);
        // A note about one analysis names it with its title in the report language (spec 011), not the English
        // title of the summary message.
        const extra = n.module
            ? moduleTitle(n.module, locale.texts, catalog)
            : n.message.startsWith(base)
              ? n.message.slice(base.length).trim()
              : '';
        const message = [NOTE_TEXTS[locale.texts][n.code], extra].filter(Boolean).join(' ');
        return { code: n.code, message, generated: (n.details ?? []).map((d) => d.generated) };
    });
}

function header(meta: RunMetadata, locale: ReportLocale): PageConfig['header'] {
    const t = PAGE_TEXTS[locale.texts];
    const source =
        meta.source.kind === 'search'
            ? fillText(t['header.source.search'], {
                  terms: meta.source.terms.join(', '),
                  location: meta.source.location,
              })
            : fillText(t['header.source.dataset'], { datasetId: meta.source.datasetId });
    const date = new Intl.DateTimeFormat(locale.numberLocale, { dateStyle: 'long', timeZone: 'UTC' }).format(
        new Date(meta.generatedAt),
    );
    return {
        title: t['header.title'],
        source,
        places: fillText(t['header.places'], { count: formatNumber(meta.placeCount, 'count', locale.numberLocale) }),
        generated: fillText(t['header.generated'], { date }),
    };
}

async function build(
    program: string | undefined,
    composition: Composition,
    meta: RunMetadata,
    locale: ReportLocale,
    notes: UserNote[],
    deps: RenderDeps,
): Promise<{ html: string; prepared?: PreparedProgram; basemap?: Basemap; notes: UserNote[] }> {
    const prepared = program ? prepareProgram(program, composition.store, deps.catalog, locale) : undefined;
    const basemap = prepared ? await prepareBasemap(prepared.maps, composition.store, deps.map) : undefined;
    const allNotes =
        basemap?.kind === 'neutral' && BASEMAP_NOTED_REASONS.has(basemap.reason)
            ? [...notes, note('map-basemap-unavailable')]
            : notes;
    const config: PageConfig = {
        language: locale.language,
        numberLocale: locale.numberLocale,
        texts: PAGE_TEXTS[locale.texts],
        header: header(meta, locale),
        notes: pageNotes(allNotes, locale, deps.catalog),
        filters: pageFilters(composition.runs, deps.catalog, locale),
        basemap: basemap ?? null,
    };
    const html = assembleDocument({
        language: locale.language,
        title: config.header.title,
        noscript: PAGE_TEXTS[locale.texts].noscript,
        config,
        program: prepared?.program ?? '',
        data: prepared
            ? collectData(prepared.dataKeys, composition.store, {
                  locale,
                  moduleOf: (runId) => composition.runs.find((r) => r.runId === runId)?.module,
              })
            : {},
        ...(deps.app ? { app: deps.app } : {}),
    });
    return {
        html,
        notes: allNotes,
        ...(prepared ? { prepared } : {}),
        ...(basemap ? { basemap } : {}),
    };
}

/**
 * Renders the report (FR-001–FR-025). Falls back to the layout built by code when the LLM layout cannot be
 * rendered (FR-009); throws only when the fallback fails too.
 */
export async function renderReport(
    composition: Composition,
    meta: RunMetadata,
    deps: RenderDeps,
): Promise<RenderedReport> {
    const locale = reportLocale(composition.language);
    let layoutOrigin: RenderedReport['layoutOrigin'] = composition.origin.layout;
    let result: Awaited<ReturnType<typeof build>>;
    try {
        result = await build(composition.layout?.program, composition, meta, locale, composition.notes, deps);
    } catch (error) {
        if (!composition.layout || composition.origin.layout === 'fallback') throw error;
        deps.logger.warning('Rendering the custom layout failed: using the standard layout', {
            error: error instanceof Error ? error.message : String(error),
        });
        const fallback = buildFallbackLayout(composition.runs, composition.store, deps.catalog, locale.language);
        result = await build(
            fallback,
            composition,
            meta,
            locale,
            [...composition.notes, note('render-fallback')],
            deps,
        );
        layoutOrigin = 'render-fallback';
    }
    const warnings = [
        ...(result.prepared?.missingPlaceholders ?? []).map((k) => `Placeholder without a numeric value: ${k}`),
        ...(result.prepared?.prunedStatements ?? []).map((s) => `Unreachable statement removed: ${s}`),
    ];
    for (const w of warnings) deps.logger.warning(w);
    if (result.basemap) {
        deps.logger.info('Map background prepared', {
            kind: result.basemap.kind,
            ...(result.basemap.kind === 'neutral' ? { reason: result.basemap.reason } : {}),
        });
    }
    const basemap = result.basemap
        ? result.basemap.kind === 'neutral'
            ? { kind: 'neutral' as const, reason: result.basemap.reason }
            : { kind: 'tiles' as const }
        : { kind: 'neutral' as const, reason: 'no-map' as const };
    return {
        html: result.html,
        bytes: Buffer.byteLength(result.html, 'utf8'),
        layoutOrigin,
        locale,
        basemap,
        notes: result.notes,
        warnings,
    };
}
