import { z } from 'zod';

/**
 * Minimum raw schemas of the two supported scrapers (spec 001 FR-008, D1/D2):
 * curious_coder/facebook-ads-library-scraper (snake_case) and apify/facebook-ads-scraper (camelCase).
 * Only the fields every ad must have; the rest is read leniently by `normalize.ts`.
 */

const id = z.union([z.string().min(1), z.number().int()]).transform(String);
/** Unix seconds. */
const unixSeconds = z.number().int().positive();

export const RawCuriousAdSchema = z.looseObject({
    ad_archive_id: id,
    page_id: id,
    page_name: z.string(),
    start_date: unixSeconds,
    snapshot: z.looseObject({}),
});

export const RawApifyAdSchema = z.looseObject({
    adArchiveID: id,
    pageID: id,
    pageName: z.string(),
    startDate: unixSeconds,
    snapshot: z.looseObject({}),
});

export type RawFormat = 'curious_coder' | 'apify';

/** Row of the scraper that reports a failed source (private or missing page), e.g. `{ error, errorCode, url }`. */
export const RawErrorRowSchema = z.looseObject({ error: z.string(), url: z.string().optional() });

/** Format of a row, or null when it is neither an ad of a supported scraper nor an error row. */
export function rowFormat(row: unknown): RawFormat | null {
    if (RawCuriousAdSchema.safeParse(row).success) return 'curious_coder';
    if (RawApifyAdSchema.safeParse(row).success) return 'apify';
    return null;
}

export function isErrorRow(row: unknown): row is { error: string; url?: string } {
    return rowFormat(row) === null && RawErrorRowSchema.safeParse(row).success;
}
