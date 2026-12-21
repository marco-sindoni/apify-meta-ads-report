import { z } from 'zod';

const UntrustedTextSchema = z.strictObject({ untrusted: z.string() });

export const REASON_CODES = ['noOffer', 'lowShare', 'highDemand'] as const;
export const ReasonCodeSchema = z.enum(REASON_CODES);
export type ReasonCode = z.infer<typeof ReasonCodeSchema>;

/** Why a zone scores high (data-model.md Reason): fixed label, numbers in `values`. */
export const ReasonSchema = z.strictObject({
    code: ReasonCodeSchema,
    label: z.string(),
    values: z.record(z.string(), z.number()),
});
export type Reason = z.infer<typeof ReasonSchema>;

const BoundsShape = {
    lat: z.number(),
    lng: z.number(),
    south: z.number(),
    west: z.number(),
    north: z.number(),
    east: z.number(),
};

/** A row of the `zones` table (data-model.md Zone). */
export const ZoneSchema = z.strictObject({
    ref: z.string(),
    label: z.string(),
    places: z.number().int().min(1),
    offer: z.number().int().min(0),
    context: z.number().int().min(0),
    offerDensity: z.number().min(0),
    reviews: z.number().int().min(0),
    reviewsPerPlace: z.number().min(0).nullable(),
    avgRating: z.number().nullable(),
    judgeable: z.boolean(),
    score: z.number().int().min(0).max(100).nullable(),
    underserved: z.boolean(),
    ...BoundsShape,
});
export type Zone = z.infer<typeof ZoneSchema>;

/** A row of the `ranking` table (data-model.md RankedZone). */
export const RankedZoneSchema = ZoneSchema.extend({
    rank: z.number().int().min(1),
    score: z.number().int().min(0).max(100),
    reasons: z.array(ReasonSchema),
});
export type RankedZone = z.infer<typeof RankedZoneSchema>;

/** A row of the `gaps` table (data-model.md PossibleGap). */
export const PossibleGapSchema = z.strictObject({
    ref: z.string(),
    populatedNeighbors: z.number().int().min(3).max(4),
    ...BoundsShape,
});
export type PossibleGap = z.infer<typeof PossibleGapSchema>;

/** A row of the internal `placeZones` table (data-model.md PlaceZone). */
export const PlaceZoneSchema = z.strictObject({ id: z.string(), zone: z.string().nullable() });
export type PlaceZone = z.infer<typeof PlaceZoneSchema>;

/** A row of the composer selection: aggregates only, no place rows. */
export const ZoneSelectionRowSchema = z.strictObject({
    rank: z.number().int().min(1),
    ref: z.string(),
    label: UntrustedTextSchema,
    score: z.number().int().min(0).max(100),
    reasons: z.array(ReasonCodeSchema),
    offer: z.number().int().min(0),
    context: z.number().int().min(0),
    reviewsPerPlace: z.number().nullable(),
});
export type ZoneSelectionRow = z.infer<typeof ZoneSelectionRowSchema>;

export const DENSITY_METRICS = [
    'placesAnalyzed',
    'isolatedExcluded',
    'offerPlaces',
    'contextPlaces',
    'cellSizeMeters',
    'zonesWithPlaces',
    'judgeableZones',
    'underservedZones',
    'possibleGaps',
    'areaReviewsPerPlace',
    'areaShare',
    'topScore',
] as const;
export type DensityMetric = (typeof DENSITY_METRICS)[number];

export const DENSITY_NOTE_CODES = [
    'relative-measure',
    'no-context',
    'no-matching-category',
    'too-few-zones',
    'isolated-excluded',
    'possibly-incomplete',
    'possible-gaps',
    'cell-size-raised',
] as const;
export type DensityNoteCode = (typeof DENSITY_NOTE_CODES)[number];

const AggregateRowSchema = z.strictObject({
    key: z.string(),
    label: z.union([z.string(), UntrustedTextSchema]),
    count: z.number().int().min(0),
});

/** Result of a density run, checked by the catalog (spec 003, FR-007). */
export const DensityResultSchema = z.strictObject({
    tables: z.strictObject({
        zones: z.array(ZoneSchema),
        ranking: z.array(RankedZoneSchema),
        gaps: z.array(PossibleGapSchema),
        placeZones: z.array(PlaceZoneSchema),
    }),
    selection: z.array(ZoneSelectionRowSchema),
    aggregates: z.strictObject({ byZone: z.array(AggregateRowSchema) }),
    metrics: z.strictObject(
        Object.fromEntries(DENSITY_METRICS.map((m) => [m, z.number()])) as Record<DensityMetric, z.ZodNumber>,
    ),
    notes: z.array(
        z.strictObject({
            code: z.enum(DENSITY_NOTE_CODES),
            message: z.string(),
            values: z.record(z.string(), z.union([z.number(), z.string()])).optional(),
        }),
    ),
});
