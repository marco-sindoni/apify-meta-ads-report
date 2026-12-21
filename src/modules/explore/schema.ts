import { z } from 'zod';
import { EXPLORE } from './config.js';

const UntrustedTextSchema = z.strictObject({ untrusted: z.string() });
const Share = z.number().min(0).max(1);

/** Fixed group label codes, translated by the page (research R9). */
export const GROUP_LABEL_CODES = [
    ...EXPLORE.RATING_BANDS.map((b) => b.code),
    ...EXPLORE.REVIEW_BANDS.map((b) => b.code),
    'yes',
    'no',
    'notGiven',
    'others',
] as const;
export type GroupLabelCode = (typeof GROUP_LABEL_CODES)[number];

/** English labels of the fixed groups (the page translates them by code). */
export const GROUP_LABELS = Object.freeze({
    ...Object.fromEntries([...EXPLORE.RATING_BANDS, ...EXPLORE.REVIEW_BANDS].map((b) => [b.code, b.label])),
    yes: 'Yes',
    no: 'No',
    notGiven: 'Not given',
    others: 'Others',
}) as Readonly<Record<GroupLabelCode, string>>;

/** Field names quoted in notes, by the `field.*` code of their `values` (English). */
export const FIELD_LABELS = Object.freeze({
    'field.rating': 'rating',
    'field.reviewsCount': 'review count',
    'field.claimed': 'listing claim status',
    'field.postalCode': 'postal code',
    'field.neighborhood': 'neighborhood',
    'field.website': 'website',
    'field.phone': 'phone number',
    'field.hours': 'opening hours',
    'field.category': 'category',
});
export type FieldCode = keyof typeof FIELD_LABELS;

/** A row of the `groups` table (data-model.md GroupRow). */
export const GroupRowSchema = z.strictObject({
    rank: z.number().int().min(1).nullable(),
    key: z.string(),
    code: z.enum(GROUP_LABEL_CODES).nullable(),
    label: z.string(),
    count: z.number().int().min(1),
    share: Share,
    avgRating: z.number().nullable(),
    totalReviews: z.number().int().min(0),
    medianReviews: z.number().nullable(),
    websiteShare: Share.nullable(),
    claimedShare: Share.nullable(),
    fewPlaces: z.boolean(),
});
export type GroupRow = z.infer<typeof GroupRowSchema>;

/** A row of the `places` table (data-model.md PlaceRow). */
export const PlaceRowSchema = z.strictObject({
    rank: z.number().int().min(1),
    placeId: z.string(),
    name: z.string(),
    category: z.string(),
    rating: z.number().nullable(),
    reviewsCount: z.number().nullable(),
    website: z.boolean(),
    phone: z.boolean(),
    claimed: z.boolean().nullable(),
    postalCode: z.string().nullable(),
    neighborhood: z.string().nullable(),
    lat: z.number(),
    lng: z.number(),
    mapsUrl: z.string().nullable(),
});
export type PlaceRow = z.infer<typeof PlaceRowSchema>;

/** A row of the internal `matches` table (data-model.md MatchRow). */
export const MatchRowSchema = z.strictObject({
    placeId: z.string(),
    matched: z.boolean(),
    rank: z.number().int().min(1).nullable(),
});
export type MatchRow = z.infer<typeof MatchRowSchema>;

/** Composer selection rows: key fields only, scraped text marked (spec FR-018). */
export const GroupSelectionRowSchema = z.strictObject({
    rank: z.number().int().min(1).nullable(),
    label: z.union([z.string(), UntrustedTextSchema]),
    count: z.number().int().min(1),
    share: Share,
    avgRating: z.number().nullable(),
    totalReviews: z.number().int().min(0),
});
export const PlaceSelectionRowSchema = z.strictObject({
    rank: z.number().int().min(1),
    name: UntrustedTextSchema,
    category: UntrustedTextSchema,
    rating: z.number().nullable(),
    reviewsCount: z.number().nullable(),
});
export type GroupSelectionRow = z.infer<typeof GroupSelectionRowSchema>;
export type PlaceSelectionRow = z.infer<typeof PlaceSelectionRowSchema>;

export const EXPLORE_METRICS = [
    'placesAnalyzed',
    'matchedPlaces',
    'matchedShare',
    'avgRating',
    'medianReviews',
    'groupCount',
    'missingExcluded',
] as const;
export type ExploreMetric = (typeof EXPLORE_METRICS)[number];

export const EXPLORE_NOTE_CODES = [
    'no-match',
    'missing-values',
    'field-not-collected',
    'group-field-sparse',
    'small-groups-excluded',
    'groups-merged',
    'few-places',
    'collection-incomplete',
] as const;
export type ExploreNoteCode = (typeof EXPLORE_NOTE_CODES)[number];

const AggregateRowSchema = z.strictObject({
    key: z.string(),
    code: z.enum(GROUP_LABEL_CODES).nullable(),
    label: z.union([z.string(), UntrustedTextSchema]),
    count: z.number().int().min(0),
});

/** Result of an explore run, checked by the catalog (spec 003, FR-007). */
export const ExploreResultSchema = z.strictObject({
    tables: z.strictObject({
        groups: z.array(GroupRowSchema),
        places: z.array(PlaceRowSchema),
        matches: z.array(MatchRowSchema),
    }),
    selection: z.union([z.array(GroupSelectionRowSchema), z.array(PlaceSelectionRowSchema)]),
    aggregates: z.strictObject({ byGroup: z.array(AggregateRowSchema) }),
    metrics: z.strictObject(
        Object.fromEntries(EXPLORE_METRICS.map((m) => [m, z.number()])) as Record<ExploreMetric, z.ZodNumber>,
    ),
    notes: z.array(
        z.strictObject({
            code: z.enum(EXPLORE_NOTE_CODES),
            message: z.string(),
            values: z.record(z.string(), z.union([z.number(), z.string()])).optional(),
        }),
    ),
});
