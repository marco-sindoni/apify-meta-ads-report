import { z } from 'zod';
import type { Ad } from '../data/types.js';
import { excerpt, untrusted, UntrustedSchema } from './shared.js';
import type { ColumnDeclaration } from './types.js';

/** One ad as a table row: the same columns in longevity, messaging examples and explore. */
export const AdRowSchema = z.strictObject({
    rank: z.number().int().min(1),
    advertiser: z.string(),
    daysRunning: z.number().int(),
    startDate: z.string(),
    active: z.boolean(),
    versions: z.number().int(),
    format: z.string(),
    platforms: z.string(),
    offers: z.string(),
    text: z.string().nullable(),
    cta: z.string().nullable(),
    landingDomain: z.string().nullable(),
    euReach: z.number().nullable(),
    libraryUrl: z.string(),
    id: z.string(),
});
export type AdRow = z.infer<typeof AdRowSchema>;

export function adRow(a: Ad, rank: number): AdRow {
    return {
        rank,
        advertiser: a.advertiserName,
        daysRunning: a.daysRunning,
        startDate: a.startDate,
        active: a.active,
        versions: a.versions,
        format: a.format,
        platforms: a.platforms.join(', '),
        offers: a.offers.join(', '),
        text: excerpt(a.text ?? a.title, 200),
        cta: a.cta,
        landingDomain: a.landingDomain,
        euReach: a.euReach,
        libraryUrl: a.libraryUrl,
        id: a.id,
    };
}

/** The first eight are those of the standard layout. */
export const AD_ROW_COLUMNS: readonly ColumnDeclaration[] = [
    { name: 'rank', description: 'Position, 1 = first', format: 'count' },
    { name: 'advertiser', description: 'Page name' },
    { name: 'daysRunning', description: 'Days the ad has been running', format: 'count' },
    { name: 'text', description: 'Start of the ad text' },
    { name: 'libraryUrl', description: 'Link to the ad in the Meta Ad Library' },
    { name: 'offers', description: 'Offer codes, comma separated' },
    { name: 'format', description: 'image, video, carousel, dynamic or other' },
    { name: 'versions', description: 'Versions of the ad: grouped by Meta or with the same text', format: 'count' },
    { name: 'cta', description: 'Call to action' },
    { name: 'startDate', description: 'Start date YYYY-MM-DD' },
    { name: 'active', description: 'Still running' },
    { name: 'platforms', description: 'Platforms, comma separated' },
    { name: 'landingDomain', description: 'Landing domain' },
    { name: 'euReach', description: 'EU/UK reach, or null', format: 'count' },
    { name: 'id', description: 'Ad Library id' },
];

/** A row of a composer selection about one ad: scraped text marked untrusted, short. */
export const AdSelectionSchema = z.strictObject({
    rank: z.number().int(),
    advertiser: UntrustedSchema,
    daysRunning: z.number().int(),
    format: z.string(),
    versions: z.number().int(),
    offers: z.array(z.string()),
    text: UntrustedSchema.nullable(),
});

export function adSelection(a: Ad, rank: number): z.infer<typeof AdSelectionSchema> {
    const t = excerpt(a.text ?? a.title, 120);
    return {
        rank,
        advertiser: untrusted(a.advertiserName),
        daysRunning: a.daysRunning,
        format: a.format,
        versions: a.versions,
        offers: [...a.offers],
        text: t === null ? null : untrusted(t),
    };
}
