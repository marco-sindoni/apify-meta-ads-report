/** renderReport: from the composition to the self-contained document (contracts/render.md). */
import { buildFallbackLayout } from '../compose/layout/fallback.js';
import { note } from '../compose/notes.js';
import type { Composition, UserNote } from '../compose/types.js';
import type { Catalog } from '../modules/catalog.js';
import { assembleDocument, type AppCode } from './document.js';
import { collectData } from './embed.js';
import { formatNumber, reportLocale } from './format.js';
import { prepareProgram } from './program.js';
import { codeLabel } from './labels.js';
import { moduleTitle, pageFilters } from './filters.js';
import { fillText, NOTE_TEXTS, PAGE_TEXTS } from './texts.js';
import {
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

function sourceText(source: RunMetadata['source'], t: (typeof PAGE_TEXTS)['en'], locale: ReportLocale): string {
    switch (source.kind) {
        case 'advertisers':
            return fillText(t['header.source.advertisers'], { names: source.names.join(', ') });
        case 'keyword':
            return source.country === 'ALL'
                ? fillText(t['header.source.keywordAll'], { keyword: source.keyword })
                : fillText(t['header.source.keyword'], {
                      keyword: source.keyword,
                      country: codeLabel('country', source.country, locale),
                  });
        case 'dataset':
            return fillText(t['header.source.dataset'], { datasetId: source.datasetId });
    }
}

function header(meta: RunMetadata, locale: ReportLocale): PageConfig['header'] {
    const t = PAGE_TEXTS[locale.texts];
    const source = sourceText(meta.source, t, locale);
    const date = new Intl.DateTimeFormat(locale.numberLocale, { dateStyle: 'long', timeZone: 'UTC' }).format(
        new Date(meta.generatedAt),
    );
    return {
        title: t['header.title'],
        source,
        ads: fillText(t['header.ads'], { count: formatNumber(meta.adCount, 'count', locale.numberLocale) }),
        generated: fillText(t['header.generated'], { date }),
    };
}

function build(
    program: string | undefined,
    composition: Composition,
    meta: RunMetadata,
    locale: ReportLocale,
    notes: UserNote[],
    deps: RenderDeps,
): { html: string; prepared?: PreparedProgram; notes: UserNote[] } {
    const prepared = program ? prepareProgram(program, composition.store, deps.catalog, locale) : undefined;
    const config: PageConfig = {
        language: locale.language,
        numberLocale: locale.numberLocale,
        texts: PAGE_TEXTS[locale.texts],
        header: header(meta, locale),
        notes: pageNotes(notes, locale, deps.catalog),
        filters: pageFilters(composition.runs, deps.catalog, locale),
    };
    const html = assembleDocument({
        language: locale.language,
        title: config.header.title,
        noscript: PAGE_TEXTS[locale.texts].noscript,
        config,
        program: prepared?.program ?? '',
        data: prepared ? collectData(prepared.dataKeys, composition.store, locale) : {},
        ...(deps.app ? { app: deps.app } : {}),
    });
    return {
        html,
        notes,
        ...(prepared ? { prepared } : {}),
    };
}

/**
 * Renders the report (FR-001–FR-025). Falls back to the layout built by code when the LLM layout cannot be
 * rendered (FR-009); throws only when the fallback fails too.
 */
export function renderReport(composition: Composition, meta: RunMetadata, deps: RenderDeps): RenderedReport {
    const locale = reportLocale(composition.language);
    let layoutOrigin: RenderedReport['layoutOrigin'] = composition.origin.layout;
    let result: ReturnType<typeof build>;
    try {
        result = build(composition.layout?.program, composition, meta, locale, composition.notes, deps);
    } catch (error) {
        if (!composition.layout || composition.origin.layout === 'fallback') throw error;
        deps.logger.warning('Rendering the custom layout failed: using the standard layout', {
            error: error instanceof Error ? error.message : String(error),
        });
        const fallback = buildFallbackLayout(composition.runs, composition.store, deps.catalog, locale.language);
        result = build(fallback, composition, meta, locale, [...composition.notes, note('render-fallback')], deps);
        layoutOrigin = 'render-fallback';
    }
    const warnings = [
        ...(result.prepared?.missingPlaceholders ?? []).map((k) => `Placeholder without a numeric value: ${k}`),
        ...(result.prepared?.prunedStatements ?? []).map((s) => `Unreachable statement removed: ${s}`),
    ];
    for (const w of warnings) deps.logger.warning(w);
    return {
        html: result.html,
        bytes: Buffer.byteLength(result.html, 'utf8'),
        layoutOrigin,
        locale,
        notes: result.notes,
        warnings,
    };
}
