import { compose } from '../../src/compose/index.js';
import type { Composition } from '../../src/compose/types.js';
import type { AcceptedResult, Language } from '../../src/data/types.js';
import { createCatalog } from '../../src/modules/index.js';
import { renderReport, type RenderDeps } from '../../src/render/index.js';
import type { RenderedReport, RunMetadata } from '../../src/render/types.js';
import { FakeLlm, selection, type Scripted } from '../compose/fake-llm.js';
import { COLLECTED_AT } from '../data/helpers.js';
import { curious } from '../modules/helpers.js';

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

/** A rich Italian layout for a `messaging` run: KPIs, charts, table with links, tabs. */
export const RICH_LAYOUT_IT = `root = Stack([head, kpis, tabs])
head = CardHeader("Cosa promettono i concorrenti", "Offerte, leve e annunci di esempio")
kpis = Stack([k1, k2, k3], "row", "m", "stretch", "start", true)
k1 = Card([TextContent("Annunci con un'offerta", "small"), TextContent("{{messaging.metrics.offerShare}}", "large-heavy")], "sunk")
k2 = Card([TextContent("Con uno sconto", "small"), TextContent("{{messaging.metrics.discountShare}}", "large-heavy")], "sunk")
k3 = Card([TextContent("Siti di arrivo", "small"), TextContent("{{messaging.metrics.domainCount}}", "large-heavy")], "sunk")
offers = Query("get_report_data", {key: "messaging.offers"}, [])
angles = Query("get_report_data", {key: "messaging.angles"}, [])
ads = Query("get_report_data", {key: "messaging.examples"}, [])
intro = TextContent("Su **{{messaging.metrics.adsWithText}}** annunci con testo, {{messaging.metrics.adsWithOffer}} contengono un'offerta.")
table = Table([Col("Inserzionista", ads.advertiser), Col("Testo", ads.text), Col("Offerte", ads.offers), Col("Giorni", ads.daysRunning, "number"), Col("Inizio", ads.startDate), Col("Copertura", ads.euReach), Col("Link", ads.libraryUrl)])
offerChart = HorizontalBarChart(offers.offer, [Series("Annunci", offers.ads)])
angleChart = PieChart(angles.angle, angles.ads, "donut")
tabs = Card([CardHeader("Messaggi"), intro, Tabs([TabItem("offers", "Offerte", [offerChart]), TabItem("angles", "Leve", [angleChart]), TabItem("ads", "Annunci", [table])])])`;

/** A simple English layout for a `longevity` run. */
export const SIMPLE_LAYOUT_EN = `root = Stack([head, intro, card, chartCard])
head = CardHeader("Ads that keep running")
intro = TextContent("{{longevity.metrics.activeAds}} ads are still running; {{longevity.metrics.over90Share}} of them for over a quarter.")
ads = Query("get_report_data", {key: "longevity.ads"}, [])
pages = Query("get_report_data", {key: "longevity.byAdvertiser"}, [])
card = Card([CardHeader("The ads"), Table([Col("Advertiser", ads.advertiser), Col("Days", ads.daysRunning, "number"), Col("Text", ads.text), Col("Format", ads.format), Col("Link", ads.libraryUrl)])])
chartCard = Card([CardHeader("By advertiser"), HorizontalBarChart(pages.advertiser, [Series("Running ads", pages.activeAds)])])`;

export interface ComposeOptions {
    layout?: Scripted;
    /** Answer to the correction request, when the first layout is rejected (spec 012). */
    correction?: Scripted;
    question?: string;
    params?: object;
    /** Runs chosen by the fake LLM; default one longevity run with `params`. */
    runs?: { module: string; params?: object; as?: string }[];
}

/** Composition with the fake LLM: a layout answer, or the fallback when `layout` is undefined. */
export async function composeWith(data: AcceptedResult, options: ComposeOptions = {}): Promise<Composition> {
    const script: Scripted[] = [];
    if (options.question) {
        script.push(
            selection(options.runs ?? [{ module: 'longevity', params: options.params ?? {} }]),
        );
    }
    script.push(options.layout ?? { error: 'http' });
    if (options.correction !== undefined) script.push(options.correction);
    return compose({
        ...(options.question ? { question: options.question } : {}),
        ads: data.ads,
        quality: data.quality,
        context: { collectedAt: COLLECTED_AT },
        catalog,
        llm: new FakeLlm(script),
        logger: { info: () => undefined },
    });
}

export function metaFor(data: AcceptedResult): RunMetadata {
    return {
        source: { kind: 'keyword', keyword: 'materassi', country: 'IT' },
        adCount: data.ads.length,
        generatedAt: '2026-12-21T21:20:00.000Z',
    };
}

export function render(composition: Composition, meta: RunMetadata, deps: Partial<RenderDeps> = {}): RenderedReport {
    return renderReport(composition, meta, { catalog, logger: silentLogger, ...deps });
}

/** Ads repeated from the real fixture with unique ids and page names. */
export function manyAds(count: number, language: Language = 'en'): AcceptedResult {
    const data = curious(language);
    const ads = Array.from({ length: count }, (_, i) => {
        const a = data.ads[i % data.ads.length]!;
        return { ...a, id: `${a.id}-${i}` };
    });
    return { ...data, ads, quality: { ...data.quality, profile: { ...data.quality.profile, adCount: count } } };
}
