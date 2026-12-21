import { z } from 'zod';

/** Output types of the validation and normalization phase (data-model.md). */

/** Minutes since midnight; 1440 marks the end of the day. */
export const IntervalSchema = z
    .object({
        start: z.number().int().min(0).max(1439),
        end: z.number().int().min(1).max(1440),
    })
    .refine((i) => i.start < i.end, { message: 'start must be before end' });
export type Interval = z.infer<typeof IntervalSchema>;

export const DayHoursSchema = z.discriminatedUnion('status', [
    z.object({ status: z.literal('closed') }),
    z.object({ status: z.literal('open24h') }),
    z.object({ status: z.literal('open'), intervals: z.array(IntervalSchema).min(1) }),
    z.object({ status: z.literal('unknown'), raw: z.string() }),
]);
export type DayHours = z.infer<typeof DayHoursSchema>;

/**
 * A single day whose last interval crosses midnight: `intervals` belong to the day itself,
 * `nextDay` to the following day. Only produced by the single-day parser; `parseWeekHours` resolves it.
 */
export interface OvernightDayHours {
    status: 'overnight';
    intervals: Interval[];
    nextDay: Interval[];
}

/** Seven days, index 0 = Monday ... 6 = Sunday. */
export const WeekHoursSchema = z.array(DayHoursSchema).length(7);
export type WeekHours = z.infer<typeof WeekHoursSchema>;

export const LanguageSchema = z.enum(['it', 'en', 'unsupported']);
export type Language = z.infer<typeof LanguageSchema>;

export const PlaceSchema = z.object({
    id: z.string(),
    name: z.string(),
    category: z.string(),
    categories: z.array(z.string()),
    location: z.object({ lat: z.number(), lng: z.number() }),
    rating: z.number().nullable(),
    reviewsCount: z.number().nullable(),
    /** Review counts for 1..5 stars. */
    reviewsDistribution: z.tuple([z.number(), z.number(), z.number(), z.number(), z.number()]).nullable(),
    website: z.string().nullable(),
    phone: z.string().nullable(),
    unclaimed: z.boolean().nullable(),
    hours: WeekHoursSchema.nullable(),
    serviceHours: z.record(z.string(), WeekHoursSchema),
    attributes: z.record(z.string(), z.record(z.string(), z.boolean())),
    hasReviewTexts: z.boolean(),
    /** Scraped address, only for places.json (spec 006). */
    address: z.string().nullable(),
    /** Google Maps link of the place, http/https only (spec 006). */
    mapsUrl: z.string().nullable(),
    /** Scraped postal code, verbatim: names the density zones (spec 007). */
    postalCode: z.string().nullable(),
    /** Scraped neighborhood, verbatim: names the density zones (spec 007). */
    neighborhood: z.string().nullable(),
});
export type Place = z.infer<typeof PlaceSchema>;

export const COVERAGE_FIELDS = [
    'location',
    'rating',
    'reviewsCount',
    'reviewsDistribution',
    'website',
    'phone',
    'unclaimed',
    'hours',
    'hoursParsed',
    'attributes',
    'reviewTexts',
] as const;
export const CoverageFieldSchema = z.enum(COVERAGE_FIELDS);
export type CoverageField = z.infer<typeof CoverageFieldSchema>;

export const DatasetProfileSchema = z.object({
    language: LanguageSchema,
    placeCount: z.number().int().min(0),
    coverage: z.record(CoverageFieldSchema, z.number().min(0).max(1)),
});
export type DatasetProfile = z.infer<typeof DatasetProfileSchema>;

export const MODULE_IDS = ['density', 'leads', 'hours', 'quality', 'reviewThemes', 'explore'] as const;
export const ModuleIdSchema = z.enum(MODULE_IDS);
export type ModuleId = z.infer<typeof ModuleIdSchema>;

export const ModuleStatusSchema = z.object({ available: z.boolean(), reason: z.string().optional() });
export type ModuleStatus = z.infer<typeof ModuleStatusSchema>;

export const ModuleAvailabilitySchema = z.record(ModuleIdSchema, ModuleStatusSchema);
export type ModuleAvailability = z.infer<typeof ModuleAvailabilitySchema>;

export const QualityReportSchema = z.object({
    rowsRead: z.number().int().min(0),
    rowsValid: z.number().int().min(0),
    rowsInvalid: z.number().int().min(0),
    excluded: z.object({
        permanentlyClosed: z.number().int().min(0),
        temporarilyClosed: z.number().int().min(0),
        duplicates: z.number().int().min(0),
    }),
    truncatedByLimit: z.number().int().min(0),
    profile: DatasetProfileSchema,
    modules: ModuleAvailabilitySchema,
    hoursWarnings: z.object({
        placesWithUnknownDays: z.number().int().min(0),
        /** Places whose opening hours list the same day more than once (the last one wins). */
        placesWithRepeatedDays: z.number().int().min(0),
        unknownSamples: z.array(z.string()),
    }),
});
export type QualityReport = z.infer<typeof QualityReportSchema>;

export const REJECT_REASONS = ['empty', 'not-google-maps', 'too-few-valid-rows', 'too-few-places'] as const;
export const RejectReasonSchema = z.enum(REJECT_REASONS);
export type RejectReason = z.infer<typeof RejectReasonSchema>;

export interface AcceptedResult {
    status: 'accepted';
    places: Place[];
    quality: QualityReport;
}

export interface RejectedResult {
    status: 'rejected';
    reason: RejectReason;
    /** English, self-explanatory, quotes the value found and the threshold (FR-004). */
    message: string;
    details: Record<string, number>;
}

export type ValidationResult = AcceptedResult | RejectedResult;
