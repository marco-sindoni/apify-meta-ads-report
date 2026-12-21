/** Layout programs scripted as LLM answers in the compose tests. */

/** A valid layout for a run named `leads`. */
export const GOOD_LAYOUT = `root = Stack([head, kpi, table])
head = CardHeader("Farmacie senza sito web")
kpi = TextContent("{{leads.metrics.leadCount}} farmacie da contattare")
q = Query("get_report_data", {key: "leads.all"}, [])
table = Table([Col("Nome", q.name), Col("Punteggio", q.score)])`;

/** GOOD_LAYOUT in English, for English questions (every text in the report language, spec 012). */
export const GOOD_LAYOUT_EN = `root = Stack([head, kpi, table])
head = CardHeader("Pizza places to call")
kpi = TextContent("{{leads.metrics.leadCount}} places to contact")
q = Query("get_report_data", {key: "leads.all"}, [])
table = Table([Col("Name", q.name), Col("Score", q.score)])`;

/**
 * Rejected for digits in a series name, which no repair of spec 012 can fix, written in the root statement so that
 * the partial fallback cannot drop it either.
 */
export const BAD_LAYOUT = `root = Stack([HorizontalBarChart(g.label, [Series("Le 987654 migliori farmacie", g.count)])])
g = Query("get_report_data", {key: "leads.byGap"}, [])`;

/** A valid layout for a grouped `explore` run (spec 009). */
export const EXPLORE_GROUPS_LAYOUT = `root = Stack([head, kpi, chart, table])
head = CardHeader("Farmacie per CAP")
kpi = TextContent("{{explore.metrics.matchedPlaces}} farmacie in {{explore.metrics.groupCount}} CAP")
g = Query("get_report_data", {key: "explore.groups"}, [])
chart = HorizontalBarChart(g.label, [Series("Farmacie", g.count)])
table = Table([Col("CAP", g.label), Col("Farmacie", g.count), Col("Voto medio", g.avgRating)])`;

/** A valid layout for an `explore` list run (spec 009). */
export const EXPLORE_LIST_LAYOUT = `root = Stack([head, table, map])
head = CardHeader("Many reviews, rating below {{explore.params.rating.below}}")
q = Query("get_report_data", {key: "explore.places"}, [])
table = Table([Col("Name", q.name), Col("Reviews", q.reviewsCount), Col("Rating", q.rating)])
map = PlaceMap(q)`;
