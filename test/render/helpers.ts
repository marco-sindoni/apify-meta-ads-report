import { compose } from '../../src/compose/index.js';
import type { Composition } from '../../src/compose/types.js';
import type { AcceptedResult } from '../../src/data/types.js';
import { createCatalog } from '../../src/modules/index.js';
import { renderReport, type RenderDeps } from '../../src/render/index.js';
import type { RenderedReport, RunMetadata } from '../../src/render/types.js';
import { FakeLlm, selection, type Scripted } from '../compose/fake-llm.js';
import { milano, newYork } from '../modules/helpers.js';

export const catalog = createCatalog();

export const silentLogger = { info: () => undefined, warning: () => undefined };

export function recordingLogger() {
    const warnings: string[] = [];
    const infos: string[] = [];
    return {
        warnings,
        infos,
        logger: {
            info: (m: string) => void infos.push(m),
            warning: (m: string) => void warnings.push(m),
        },
    };
}

/** A rich Italian layout for a `leads` run: KPIs, chart, table, map, tabs (US1, US2, US5). */
export const RICH_LAYOUT_IT = `root = Stack([head, kpis, tabs, mapCard])
head = CardHeader("Ristoranti e farmacie: chi contattare per primi", "Lead ordinati per priorità")
kpis = Stack([k1, k2, k3, k4], "row", "m", "stretch", "start", true)
k1 = Card([TextContent("Lead trovati", "small"), TextContent("{{leads.metrics.leadCount}}", "large-heavy")], "sunk")
k2 = Card([TextContent("Senza sito web", "small"), TextContent("{{leads.metrics.noWebsite}}", "large-heavy")], "sunk")
k3 = Card([TextContent("Quota senza sito", "small"), TextContent("{{leads.metrics.withoutWebsiteShare}}", "large-heavy")], "sunk")
k4 = Card([TextContent("Punteggio massimo", "small"), TextContent("{{leads.metrics.topScore}}", "large-heavy")], "sunk")
leads = Query("get_report_data", {key: "leads.all"}, [])
cats = Query("get_report_data", {key: "leads.byCategory"}, [])
gaps = Query("get_report_data", {key: "leads.byGap"}, [])
intro = TextContent("Su **{{leads.metrics.placesAnalyzed}}** attività analizzate, {{leads.metrics.leadCount}} hanno almeno una lacuna.")
table = Table([Col("Attività", leads.name), Col("Categoria", leads.category), Col("Punteggio", leads.score, "number"), Col("Recensioni", leads.reviewsCount, "number"), Col("Voto", leads.rating, "number"), Col("Lacune", leads.gaps), Col("Sito", leads.website)])
catChart = HorizontalBarChart(cats.label, [Series("Lead", cats.count)])
gapChart = PieChart(gaps.label, gaps.count, "donut")
tabs = Card([CardHeader("Lead"), intro, Tabs([TabItem("table", "Tabella", [table]), TabItem("cats", "Per categoria", [catChart]), TabItem("gaps", "Per lacuna", [gapChart])])])
mapCard = Card([CardHeader("Dove sono"), PlaceMap(leads, "Posizione dei lead")])`;

/** A simple English layout (no question → English). */
export const SIMPLE_LAYOUT_EN = `root = Stack([head, intro, card, chartCard])
head = CardHeader("Restaurants to contact first")
intro = TextContent("{{leads.metrics.leadCount}} of {{leads.metrics.placesAnalyzed}} places have at least one gap; average share without a website {{leads.metrics.withoutWebsiteShare}}.")
leads = Query("get_report_data", {key: "leads.all"}, [])
cats = Query("get_report_data", {key: "leads.byCategory"}, [])
card = Card([CardHeader("Leads"), Table([Col("Name", leads.name), Col("Reviews", leads.reviewsCount), Col("Rating", leads.rating), Col("Score", leads.score, "number"), Col("Website", leads.website)])])
chartCard = Card([CardHeader("By category"), HorizontalBarChart(cats.label, [Series("Leads", cats.count)])])`;

export interface ComposeOptions {
    layout?: Scripted;
    /** Answer to the correction request, when the first layout is rejected (spec 012). */
    correction?: Scripted;
    question?: string;
    language?: string;
    params?: object;
    /** Runs chosen by the fake LLM; default one leads run with `params`. */
    runs?: { module: string; params?: object; as?: string }[];
}

/** Composition with the fake LLM: a layout answer, or the fallback when `layout` is undefined. */
export async function composeWith(data: AcceptedResult, options: ComposeOptions = {}): Promise<Composition> {
    const script: Scripted[] = [];
    if (options.question) {
        script.push(
            selection(options.runs ?? [{ module: 'leads', params: options.params ?? {} }], options.language ?? 'it'),
        );
    }
    script.push(options.layout ?? { error: 'http' });
    if (options.correction !== undefined) script.push(options.correction);
    return compose({
        ...(options.question ? { question: options.question } : {}),
        places: data.places,
        quality: data.quality,
        catalog,
        llm: new FakeLlm(script),
        logger: { info: () => undefined },
    });
}

export function metaFor(data: AcceptedResult, location = 'Milano'): RunMetadata {
    return {
        source: { kind: 'search', terms: ['ristoranti', 'farmacie'], location },
        placeCount: data.places.length,
        generatedAt: '2026-12-15T10:00:00.000Z',
    };
}

export function render(
    composition: Composition,
    meta: RunMetadata,
    deps: Partial<RenderDeps> = {},
): Promise<RenderedReport> {
    return renderReport(composition, meta, { catalog, logger: silentLogger, ...deps });
}

/** Places repeated from the real fixtures with unique ids and names (spec 004 performance test). */
export function manyPlaces(count: number): AcceptedResult {
    const mi = milano();
    const base = [...mi.places, ...newYork().places];
    const places = Array.from({ length: count }, (_, i) => {
        const p = base[i % base.length]!;
        return { ...p, id: `${p.id}-${i}`, name: `${p.name} ${i}` };
    });
    return { ...mi, places, quality: { ...mi.quality, profile: { ...mi.quality.profile, placeCount: count } } };
}
