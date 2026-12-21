import { z } from 'zod';

/**
 * Schema of one row of the Google Maps Scraper (compass) output.
 *
 * Required fields (FR-002) make a row valid. Optional fields are permissive: a missing, null or
 * wrongly typed optional field becomes `null` instead of invalidating the row. Unknown keys are dropped.
 * Strings are never transformed (FR-019).
 */

/** Optional field: any value that does not match becomes null. */
const optional = <T extends z.ZodType>(schema: T) => schema.nullable().optional().catch(null);

const HoursEntrySchema = z.object({ day: z.string(), hours: z.string() });

export const RawHoursSchema = z.array(HoursEntrySchema);

export const RawPlaceSchema = z.object({
    placeId: z.string().min(1),
    title: z.string().min(1),
    categoryName: z.string(),
    location: z.object({
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
    }),
    permanentlyClosed: z.boolean(),
    temporarilyClosed: z.boolean(),

    categories: optional(z.array(z.string())),
    totalScore: optional(z.number()),
    reviewsCount: optional(z.number()),
    reviewsDistribution: optional(
        z.object({
            oneStar: z.number(),
            twoStar: z.number(),
            threeStar: z.number(),
            fourStar: z.number(),
            fiveStar: z.number(),
        }),
    ),
    website: optional(z.string()),
    phone: optional(z.string()),
    claimThisBusiness: optional(z.boolean()),
    openingHours: optional(RawHoursSchema),
    additionalOpeningHours: optional(z.record(z.string(), RawHoursSchema)),
    additionalInfo: optional(z.record(z.string(), z.array(z.record(z.string(), z.boolean())))),
    reviews: optional(z.array(z.object({ text: z.string().nullish() }).catch({ text: null }))),
    language: optional(z.string()),
    address: optional(z.string()),
    url: optional(z.string()),
    postalCode: optional(z.string()),
    neighborhood: optional(z.string()),
});

export type RawPlace = z.infer<typeof RawPlaceSchema>;
export type RawHoursEntry = z.infer<typeof HoursEntrySchema>;
