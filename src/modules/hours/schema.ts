import { z } from 'zod';

const UntrustedTextSchema = z.strictObject({ untrusted: z.string() });
const Share = z.number().min(0).max(1);

export const REASON_CODES = ['dayDrop', 'contextDrop'] as const;
export const ReasonCodeSchema = z.enum(REASON_CODES);
export type ReasonCode = z.infer<typeof ReasonCodeSchema>;

/** Why a band scores high (data-model.md Reason): fixed label, numbers in `values`. */
export const ReasonSchema = z.strictObject({
    code: ReasonCodeSchema,
    label: z.string(),
    values: z.record(z.string(), z.number()),
});
export type Reason = z.infer<typeof ReasonSchema>;

/** A row of the `week` table (data-model.md WeekSlot). */
export const WeekSlotSchema = z.strictObject({
    day: z.number().int().min(0).max(6),
    hour: z.number().int().min(0).max(23),
    offerOpen: z.number().int().min(0),
    offerBase: z.number().int().min(0),
    offerShare: Share.nullable(),
    contextOpen: z.number().int().min(0).nullable(),
    contextShare: Share.nullable(),
    active: z.boolean(),
    score: z.number().int().min(0).max(100).nullable(),
    uncovered: z.boolean(),
});
export type WeekSlot = z.infer<typeof WeekSlotSchema>;

/** A row of the `bands` table, the ranking (data-model.md UncoveredBand). */
export const UncoveredBandSchema = z.strictObject({
    rank: z.number().int().min(1),
    band: z.number().int().min(0),
    label: z.string(),
    score: z.number().int().min(0).max(100),
    reasons: z.array(ReasonSchema),
    dayFrom: z.number().int().min(0).max(6),
    dayTo: z.number().int().min(0).max(6),
    fromHour: z.number().int().min(0).max(23),
    toHour: z.number().int().min(1).max(30),
    slots: z.number().int().min(1),
    openMin: z.number().int().min(0),
    base: z.number().int().min(1),
    openShare: Share,
    bestDayShare: Share,
    contextShare: Share.nullable(),
});
export type UncoveredBand = z.infer<typeof UncoveredBandSchema>;

/** A row of the `coverers` table (data-model.md Coverer). */
export const CovererSchema = z.strictObject({
    name: z.string(),
    category: z.string(),
    bandsCovered: z.number().int().min(1),
    weeklyHours: z.number().min(0).nullable(),
    sunday: z.boolean(),
    late: z.boolean(),
    allDay: z.boolean(),
    rating: z.number().nullable(),
    reviewsCount: z.number().nullable(),
    lat: z.number(),
    lng: z.number(),
    id: z.string(),
});
export type Coverer = z.infer<typeof CovererSchema>;

/** A row of the internal `placeHours` table (data-model.md PlaceHours). */
export const PlaceHoursSchema = z.strictObject({
    id: z.string(),
    weeklyHours: z.number().min(0).nullable(),
    hoursComplete: z.boolean(),
    sunday: z.boolean().nullable(),
    late: z.boolean().nullable(),
    allDay: z.boolean().nullable(),
    bandsCovered: z.number().int().min(0),
});
export type PlaceHours = z.infer<typeof PlaceHoursSchema>;

/** A row of the composer selection: aggregates only, no place rows. */
export const BandSelectionRowSchema = z.strictObject({
    rank: z.number().int().min(1),
    band: z.number().int().min(0),
    label: z.string(),
    score: z.number().int().min(0).max(100),
    reasons: z.array(ReasonCodeSchema),
    openShare: Share,
    bestDayShare: Share,
    contextShare: Share.nullable(),
});
export type BandSelectionRow = z.infer<typeof BandSelectionRowSchema>;

export const HOURS_METRICS = [
    'placesAnalyzed',
    'offerPlaces',
    'placesWithHours',
    'hoursMissing',
    'activeSlots',
    'uncoveredBands',
    'topBand',
    'topScore',
    'sundayShare',
    'lateShare',
    'open24hPlaces',
    'windowStart',
    'windowEnd',
] as const;
export type HoursMetric = (typeof HOURS_METRICS)[number];

export const HOURS_NOTE_CODES = [
    'declared-hours',
    'no-context',
    'no-matching-category',
    'too-few-places',
    'hours-missing',
    'no-uncovered',
    'filtered',
] as const;
export type HoursNoteCode = (typeof HOURS_NOTE_CODES)[number];

const AggregateRowSchema = z.strictObject({
    key: z.string(),
    label: z.union([z.string(), UntrustedTextSchema]),
    count: z.number().int().min(0),
});

/** Result of an hours run, checked by the catalog (spec 003, FR-007). */
export const HoursResultSchema = z.strictObject({
    tables: z.strictObject({
        week: z.array(WeekSlotSchema).length(168),
        bands: z.array(UncoveredBandSchema),
        coverers: z.array(CovererSchema),
        placeHours: z.array(PlaceHoursSchema),
    }),
    selection: z.array(BandSelectionRowSchema),
    aggregates: z.strictObject({ byDay: z.array(AggregateRowSchema) }),
    metrics: z.strictObject(
        Object.fromEntries(HOURS_METRICS.map((m) => [m, z.number()])) as Record<HoursMetric, z.ZodNumber>,
    ),
    notes: z.array(
        z.strictObject({
            code: z.enum(HOURS_NOTE_CODES),
            message: z.string(),
            values: z.record(z.string(), z.union([z.number(), z.string()])).optional(),
        }),
    ),
});
