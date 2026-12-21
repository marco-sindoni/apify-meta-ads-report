/**
 * Preview pages of the report (quickstart.md §2), with the LLM simulated: no network, no cost.
 *
 *   npx tsx scripts/render-preview.ts                 # previews in out/, neutral map background
 *   npx tsx scripts/render-preview.ts --map-fixtures  # street map drawn from the OpenFreeMap tiles saved for the tests
 *
 * `--map-fixtures` (spec 014) uses the tiles in test/fixtures/map-tiles: still no network. Areas outside the saved
 * tiles get an empty street map; the output line says how many tiles were missing.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { RunMetadata } from '../src/render/index.js';
import type { Composition } from '../src/compose/types.js';
import { milano, newYork } from '../test/modules/helpers.js';
import { composeWith, metaFor, render, RICH_LAYOUT_IT, SIMPLE_LAYOUT_EN } from '../test/render/helpers.js';
import { HOSTILE_LAYOUT, hostileData } from '../test/render/hostile.js';
import { fakeMapDeps } from '../test/render/map/fakes.js';

process.env.DO_NOT_TRACK = '1';
process.env.OPENUI_TELEMETRY_DISABLED = '1';

const out = fileURLToPath(new URL('../out/', import.meta.url));
mkdirSync(out, { recursive: true });

function write(name: string, html: string, bytes: number, extra = ''): void {
    writeFileSync(`${out}${name}`, html);
    console.log(`out/${name}: ${(bytes / 1024).toFixed(0)} KB${extra}`);
}

/** Spec 012: a layout with mistakes the code repairs (data key as a name, digits in a text). */
const REPAIRABLE_LAYOUT_IT = `root = Stack([head, note, table])
head = CardHeader("Farmacie senza sito web")
note = TextContent("Ci sono 987654 farmacie da chiamare")
table = Table([Col("Nome", leads.all.name), Col("Punteggio", leads.all.score)])`;

/** Spec 012: a layout with one element that cannot be repaired, dropped by the partial fallback. */
const PARTIAL_LAYOUT_IT = `root = Stack([head, table, extra])
head = CardHeader("Farmacie senza sito web")
q = Query("get_report_data", {key: "leads.all"}, [])
table = Table([Col("Nome", q.name), Col("Punteggio", q.score)])
extra = TextContent(@Count(q))`;

/** Zone question (spec 007): density ranking, all zones and possible gaps. */
const ZONE_LAYOUT_IT = `root = Stack([head, rankCard, zoneCard, gapCard])
head = CardHeader("Dove aprire una farmacia")
z = Query("get_report_data", {key: "density.ranking"}, [])
w = Query("get_report_data", {key: "density.zones"}, [])
g = Query("get_report_data", {key: "density.gaps"}, [])
rankCard = Card([CardHeader("Zone poco servite"), ZoneMap(z, "score", "Punteggio: più alto = meno servita"), Table([Col("Zona", z.label), Col("Punteggio", z.score), Col("Farmacie", z.offer), Col("Recensioni per locale", z.reviewsPerPlace)])])
zoneCard = Card([CardHeader("Farmacie per zona"), ZoneMap(w, "offer")])
gapCard = Card([CardHeader("Possibili vuoti"), Table([Col("Zona", g.ref), Col("Vicini popolati", g.populatedNeighbors)])])`;

const ZONE_LAYOUT_EN = `root = Stack([head, rankCard, zoneCard])
head = CardHeader("Where to open a steak house")
z = Query("get_report_data", {key: "density.ranking"}, [])
w = Query("get_report_data", {key: "density.zones"}, [])
rankCard = Card([CardHeader("Underserved zones"), ZoneMap(z, "score", "Higher score = less served"), Table([Col("Zone", z.label), Col("Score", z.score), Col("Steak houses", z.offer), Col("Reviews per place", z.reviewsPerPlace)])])
zoneCard = Card([CardHeader("Steak houses per zone"), ZoneMap(w, "offer")])`;

/** Opening-hours question (spec 008): week grid, uncovered bands, who covers them. */
const HOURS_LAYOUT_IT = `root = Stack([head, intro, kpis, weekCard, bandCard, whoCard])
head = CardHeader("Quando mancano farmacie aperte")
intro = Callout("info", "Fascia più scoperta", "{{hours.metrics.topBand}}: le farmacie aperte sono poche rispetto agli altri giorni o agli altri negozi.")
kpis = Stack([kSun, kLate, kAll], "row", "m", "stretch", "start", true)
kSun = Card([TextContent("Aperte la domenica", "small"), TextContent("{{hours.metrics.sundayShare}}", "large-heavy")], "sunk")
kLate = Card([TextContent("Aperte la sera tardi", "small"), TextContent("{{hours.metrics.lateShare}}", "large-heavy")], "sunk")
kAll = Card([TextContent("Sempre aperte", "small"), TextContent("{{hours.metrics.open24hPlaces}}", "large-heavy")], "sunk")
w = Query("get_report_data", {key: "hours.week"}, [])
b = Query("get_report_data", {key: "hours.bands"}, [])
c = Query("get_report_data", {key: "hours.coverers"}, [])
weekCard = Card([CardHeader("La settimana"), WeekGrid(w, "offerShare", "Quota di farmacie aperte, ora per ora")])
bandCard = Card([CardHeader("Fasce scoperte"), Table([Col("Fascia", b.band), Col("Punteggio", b.score), Col("Farmacie aperte", b.openShare), Col("Negozi aperti", b.contextShare), Col("Motivi", b.reasons)])])
whoCard = Card([CardHeader("Chi è aperto nelle fasce scoperte"), Table([Col("Farmacia", c.name), Col("Fasce coperte", c.bandsCovered), Col("Ore a settimana", c.weeklyHours), Col("Domenica", c.sunday)]), PlaceMap(c, "Farmacie aperte nelle fasce scoperte")])`;

const HOURS_LAYOUT_EN = `root = Stack([head, intro, weekCard, bandCard])
head = CardHeader("When restaurants close late")
intro = TextContent("Most uncovered band: {{hours.metrics.topBand}}. Restaurants open late on some day: {{hours.metrics.lateShare}}.")
w = Query("get_report_data", {key: "hours.week"}, [])
b = Query("get_report_data", {key: "hours.bands"}, [])
weekCard = Card([CardHeader("The week"), WeekGrid(w, "offerShare", "Share of restaurants open")])
bandCard = Card([CardHeader("Uncovered bands"), Table([Col("Band", b.band), Col("Score", b.score), Col("Open", b.openShare), Col("Best day", b.bestDayShare)])])`;

/** Explore questions (spec 009): pharmacies per postal code, filtered list of restaurants. */
const EXPLORE_GROUPS_IT = `root = Stack([head, intro, kpis, chartCard, tableCard])
head = CardHeader("Farmacie per CAP")
intro = TextContent("Le {{explore.metrics.matchedPlaces}} farmacie trovate stanno in {{explore.metrics.groupCount}} CAP diversi.")
kA = Card([TextContent("Farmacie", "small"), TextContent("{{explore.metrics.matchedPlaces}}", "large-heavy")], "sunk")
kB = Card([TextContent("Valutazione media", "small"), TextContent("{{explore.metrics.avgRating}}", "large-heavy")], "sunk")
kpis = Stack([kA, kB], "row", "m", "stretch", "start", true)
g = Query("get_report_data", {key: "explore.groups"}, [])
chartCard = Card([CardHeader("Farmacie per CAP"), HorizontalBarChart(g.label, [Series("Farmacie", g.count)])])
tableCard = Card([CardHeader("Dettaglio"), Table([Col("CAP", g.label), Col("Farmacie", g.count), Col("Quota", g.share), Col("Valutazione media", g.avgRating), Col("Recensioni", g.totalReviews), Col("Con sito web", g.websiteShare)])])`;

const EXPLORE_LIST_EN = `root = Stack([head, intro, tableCard, mapCard])
head = CardHeader("Busy restaurants with room to improve")
intro = TextContent("{{explore.metrics.matchedPlaces}} restaurants have at least {{explore.params.reviews.atLeast}} reviews and a rating below {{explore.params.rating.below}}.")
q = Query("get_report_data", {key: "explore.places"}, [])
tableCard = Card([CardHeader("Most reviewed first"), Table([Col("Name", q.name), Col("Category", q.category), Col("Rating", q.rating), Col("Reviews", q.reviewsCount), Col("Website", q.website), Col("Postal code", q.postalCode)])])
mapCard = Card([CardHeader("Where they are"), PlaceMap(q, "Matching restaurants")])`;

const args = process.argv.slice(2);
const mapFixtures = args.includes('--map-fixtures');

{
    const mi = milano();
    const ny = newYork();
    const hostile = hostileData();
    const nyMeta: RunMetadata = {
        ...metaFor(ny, 'New York'),
        source: { kind: 'search', terms: ['restaurants'], location: 'New York' },
    };
    const previews: [string, Composition, RunMetadata][] = [
        [
            'preview-milano-it.html',
            await composeWith(mi, { layout: RICH_LAYOUT_IT, question: 'chi contattare' }),
            metaFor(mi),
        ],
        ['preview-newyork-en.html', await composeWith(ny, { layout: SIMPLE_LAYOUT_EN }), nyMeta],
        ['preview-newyork-fallback.html', await composeWith(ny), nyMeta],
        [
            // Fallback layout in Italian for the three modules (008 review: every report in its language).
            'preview-milano-fallback-it.html',
            await composeWith(mi, {
                question: 'farmacie: contatti, zone e orari',
                layout: { error: 'http' },
                runs: [
                    { module: 'leads', params: { categories: ['Farmacia'] } },
                    { module: 'density', params: { categories: ['Farmacia'] } },
                    { module: 'hours', params: { categories: ['Farmacia'] } },
                ],
            }),
            metaFor(mi),
        ],
        [
            'preview-milano-zone-it.html',
            await composeWith(mi, {
                layout: ZONE_LAYOUT_IT,
                question: 'dove aprire una farmacia',
                runs: [{ module: 'density', params: { categories: ['Farmacia'] } }],
            }),
            metaFor(mi),
        ],
        [
            'preview-newyork-zone-en.html',
            await composeWith(ny, {
                layout: ZONE_LAYOUT_EN,
                question: 'where to open a steak house',
                language: 'en',
                runs: [{ module: 'density', params: { categories: ['Steak house'] } }],
            }),
            nyMeta,
        ],
        [
            'preview-milano-hours-it.html',
            await composeWith(mi, {
                layout: HOURS_LAYOUT_IT,
                question: 'in che orari mancano farmacie aperte?',
                runs: [{ module: 'hours', params: { categories: ['Farmacia'] } }],
            }),
            metaFor(mi),
        ],
        [
            'preview-newyork-hours-en.html',
            await composeWith(ny, {
                layout: HOURS_LAYOUT_EN,
                question: 'When are restaurants closed late at night?',
                language: 'en',
                runs: [{ module: 'hours', params: { fromHour: 18 } }],
            }),
            nyMeta,
        ],
        [
            'preview-milano-explore-it.html',
            await composeWith(mi, {
                layout: EXPLORE_GROUPS_IT,
                question: 'quante farmacie ci sono per CAP?',
                runs: [{ module: 'explore', params: { categories: ['Farmacia'], groupBy: 'postalCode' } }],
            }),
            metaFor(mi),
        ],
        [
            'preview-newyork-explore-en.html',
            await composeWith(ny, {
                layout: EXPLORE_LIST_EN,
                question: 'Restaurants with at least 1,000 reviews and a rating below 4.5, most reviewed first',
                language: 'en',
                runs: [
                    {
                        module: 'explore',
                        params: { groupBy: 'none', reviews: { atLeast: 1000 }, rating: { below: 4.5 } },
                    },
                ],
            }),
            nyMeta,
        ],
        [
            // Spec 012: a data key used as a name and digits in a text, repaired in code.
            'preview-milano-repaired-it.html',
            await composeWith(mi, {
                layout: REPAIRABLE_LAYOUT_IT,
                question: 'farmacie senza sito web',
                runs: [{ module: 'leads', params: { categories: ['Farmacia'] } }],
            }),
            metaFor(mi),
        ],
        [
            // Spec 012: one broken element dropped twice, the rest of the LLM layout kept.
            'preview-milano-partial-it.html',
            await composeWith(mi, {
                layout: PARTIAL_LAYOUT_IT,
                correction: PARTIAL_LAYOUT_IT,
                question: 'farmacie senza sito web',
                runs: [{ module: 'leads', params: { categories: ['Farmacia'] } }],
            }),
            metaFor(mi),
        ],
        ['preview-hostile.html', await composeWith(hostile, { layout: HOSTILE_LAYOUT }), metaFor(hostile)],
    ];
    for (const [name, composition, meta] of previews) {
        const map = mapFixtures ? fakeMapDeps() : undefined;
        const report = await render(composition, meta, map ? { map } : {});
        const basemap = `${report.basemap.kind}${report.basemap.reason ? ` (${report.basemap.reason})` : ''}`;
        const missing = map && map.missing.length > 0 ? `, map tiles not saved: ${map.missing.join(" ")}` : "";
        write(
            name,
            report.html,
            report.bytes,
            `, layout ${report.layoutOrigin}, language ${report.locale.language}, basemap ${basemap}${missing}`,
        );
    }
}
