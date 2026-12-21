/** Layout programs scripted as LLM answers in the compose tests. */

/** A valid layout for a run named `longevity`, in Italian. */
export const GOOD_LAYOUT = `root = Stack([head, kpi, table])
head = CardHeader("Annunci che durano di più")
kpi = TextContent("{{longevity.metrics.activeAds}} annunci in corso")
q = Query("get_report_data", {key: "longevity.ads"}, [])
table = Table([Col("Inserzionista", q.advertiser), Col("Giorni", q.daysRunning)])`;

/** GOOD_LAYOUT in English (every text in the report language). */
export const GOOD_LAYOUT_EN = `root = Stack([head, kpi, table])
head = CardHeader("Longest-running ads")
kpi = TextContent("{{longevity.metrics.activeAds}} ads still running")
q = Query("get_report_data", {key: "longevity.ads"}, [])
table = Table([Col("Advertiser", q.advertiser), Col("Days", q.daysRunning)])`;

/**
 * Rejected for digits in a series name, which no repair can fix, written in the root statement so that the partial
 * fallback cannot drop it either.
 */
export const BAD_LAYOUT = `root = Stack([HorizontalBarChart(g.advertiser, [Series("The 987654 best ads", g.activeAds)])])
g = Query("get_report_data", {key: "longevity.byAdvertiser"}, [])`;

/** A valid layout for a grouped `explore` run. */
export const EXPLORE_GROUPS_LAYOUT = `root = Stack([head, kpi, chart, table])
head = CardHeader("Video ads by offer")
kpi = TextContent("{{explore.metrics.matchedAds}} ads in {{explore.metrics.groupCount}} groups")
g = Query("get_report_data", {key: "explore.groups"}, [])
chart = HorizontalBarChart(g.label, [Series("Ads", g.ads)])
table = Table([Col("Offer", g.label), Col("Ads", g.ads), Col("Share", g.share)])`;
