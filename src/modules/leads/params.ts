import { z } from 'zod';
import { CategoriesParamSchema, TOP_K_DESCRIPTION } from '../shared.js';

/** Gaps in a weak online presence (data-model.md GapCode). */
export const GAP_CODES = ['noWebsite', 'unclaimed', 'noPhone', 'noHours', 'lowRating'] as const;
export const GapCodeSchema = z.enum(GAP_CODES);
export type GapCode = z.infer<typeof GapCodeSchema>;

/** Settings of the leads module (data-model.md LeadsParams); `{}` gives the defaults. */
export const LeadsParamsSchema = z.strictObject({
    categories: CategoriesParamSchema,
    gaps: z
        .array(GapCodeSchema)
        .min(1)
        .refine((gaps) => new Set(gaps).size === gaps.length, { message: 'Gaps must not repeat' })
        .default([...GAP_CODES])
        .describe('Gaps that make a place a lead and count in the score'),
    minReviews: z.number().int().min(0).max(100_000).default(0).describe('Only places with at least this many reviews'),
    topK: z.number().int().min(1).max(25).default(10).describe(TOP_K_DESCRIPTION),
});
export type LeadsParams = z.infer<typeof LeadsParamsSchema>;
