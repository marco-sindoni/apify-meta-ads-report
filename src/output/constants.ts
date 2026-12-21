/** Names and limits of the run output (spec 006, contracts/output.md). */
export const OUTPUT = {
    reportKey: 'report.html',
    reportContentType: 'text/html; charset=utf-8',
    detailsKey: 'places.json',
    detailsContentType: 'application/json; charset=utf-8',
    /** Smallest report worth making: the minimum of `maxPlaces` in the input (FR-012). */
    minPlaces: 10,
    summaryMaxBytes: 20_000,
    summaryTopRows: 5,
    /** Scraped texts in the summary are cut to this many characters (research R5). */
    summaryTextMax: 120,
    summaryQuestionMax: 500,
    /** Under the 9 MB record limit of the key-value store (research R6). */
    detailsMaxBytes: 8_000_000,
    retention: "Links work as long as this run's storage is kept (data retention of your Apify plan).",
} as const;

/** Pay-per-event events (M1). Prices live in the monetization settings (spec 010). */
export const EVENTS = {
    report: 'report',
    placeAnalyzed: 'place-analyzed',
} as const;
export type EventName = (typeof EVENTS)[keyof typeof EVENTS];
