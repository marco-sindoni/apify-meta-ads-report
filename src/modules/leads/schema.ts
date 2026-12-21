import { z } from 'zod';
import { GapCodeSchema } from './params.js';

const UntrustedTextSchema = z.strictObject({ untrusted: z.string() });

/** A gap of a lead (data-model.md Gap). */
export const GapSchema = z.strictObject({
    code: GapCodeSchema,
    label: z.string(),
    values: z.strictObject({ rating: z.number(), reviewsCount: z.number() }).optional(),
});
export type Gap = z.infer<typeof GapSchema>;

export const ContactSchema = z.enum(['phone', 'website', 'none']);
export type Contact = z.infer<typeof ContactSchema>;

/** A row of the `all` table (data-model.md Lead). */
export const LeadSchema = z.strictObject({
    rank: z.number().int().min(1),
    id: z.string(),
    name: z.string(),
    category: z.string(),
    rating: z.number().nullable(),
    reviewsCount: z.number().nullable(),
    score: z.number().int().min(0).max(100),
    gaps: z.array(GapSchema).min(1),
    contact: ContactSchema,
    phone: z.string().nullable(),
    website: z.string().nullable(),
    possibleChain: z.boolean(),
    lat: z.number(),
    lng: z.number(),
});
export type Lead = z.infer<typeof LeadSchema>;

/** A row of the composer selection (data-model.md LeadSelectionRow): FR-021 fields only. */
export const LeadSelectionRowSchema = z.strictObject({
    rank: z.number().int().min(1),
    name: UntrustedTextSchema,
    category: UntrustedTextSchema,
    score: z.number().int().min(0).max(100),
    gaps: z.array(GapCodeSchema).min(1),
    reviewsCount: z.number().nullable(),
    rating: z.number().nullable(),
});
export type LeadSelectionRow = z.infer<typeof LeadSelectionRowSchema>;

export const LEADS_METRICS = [
    'placesAnalyzed',
    'leadCount',
    'noWebsite',
    'unclaimed',
    'noPhone',
    'noHours',
    'lowRating',
    'withoutWebsiteShare',
    'noContact',
    'possibleChains',
    'excludedByCategory',
    'excludedByMinReviews',
    'topScore',
] as const;
export type LeadsMetric = (typeof LEADS_METRICS)[number];

export const LEADS_NOTE_CODES = ['no-leads', 'no-matching-category', 'all-filtered-out', 'gap-not-evaluable'] as const;

const AggregateRowSchema = z.strictObject({
    key: z.string(),
    label: z.union([z.string(), UntrustedTextSchema]),
    count: z.number().int().min(0),
});

/** Result of a leads run, checked by the catalog before it reaches later stages (FR-007). */
export const LeadsResultSchema = z.strictObject({
    tables: z.strictObject({ all: z.array(LeadSchema) }),
    selection: z.array(LeadSelectionRowSchema),
    aggregates: z.strictObject({ byGap: z.array(AggregateRowSchema), byCategory: z.array(AggregateRowSchema) }),
    metrics: z.strictObject(
        Object.fromEntries(LEADS_METRICS.map((m) => [m, z.number()])) as Record<LeadsMetric, z.ZodNumber>,
    ),
    notes: z.array(
        z.strictObject({
            code: z.enum(LEADS_NOTE_CODES),
            message: z.string(),
            values: z.record(z.string(), z.union([z.number(), z.string()])).optional(),
        }),
    ),
});
