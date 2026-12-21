import { z } from 'zod';

/** Output types of the validation and normalization phase (spec 001, plan "Modello dei dati"). */

/** Report language (spec 001 FR-004): an input choice, not detected from the ads. */
export const LanguageSchema = z.enum(['it', 'en']);
export type Language = z.infer<typeof LanguageSchema>;

export const PLATFORMS = ['facebook', 'instagram', 'messenger', 'audience_network', 'threads', 'whatsapp'] as const;
export const PlatformSchema = z.enum(PLATFORMS);
export type Platform = z.infer<typeof PlatformSchema>;

export const AD_FORMATS = ['image', 'video', 'carousel', 'dynamic', 'other'] as const;
export const AdFormatSchema = z.enum(AD_FORMATS);
export type AdFormat = z.infer<typeof AdFormatSchema>;

export const OFFER_CODES = [
    'percentDiscount',
    'priceShown',
    'freeShipping',
    'freeTrial',
    'installments',
    'promoCode',
    'limitedTime',
    'newArrival',
    'gift',
    'guarantee',
] as const;
export const OfferCodeSchema = z.enum(OFFER_CODES);
export type OfferCode = z.infer<typeof OfferCodeSchema>;

export const ANGLE_CODES = ['quality', 'price', 'convenience', 'socialProof', 'urgency', 'sustainability'] as const;
export const AngleCodeSchema = z.enum(ANGLE_CODES);
export type AngleCode = z.infer<typeof AngleCodeSchema>;

export const AdSchema = z.object({
    id: z.string(),
    /** Meta Ad Library link of the ad, http/https only. */
    libraryUrl: z.string(),
    advertiserId: z.string(),
    /** Scraped page name (untrusted text). */
    advertiserName: z.string(),
    advertiserCategory: z.string().nullable(),
    igFollowers: z.number().nullable(),
    pageLikes: z.number().nullable(),
    /** ISO date (YYYY-MM-DD). */
    startDate: z.string(),
    /** ISO date; null when Meta gives none. For active ads it is Meta's estimate. */
    endDate: z.string().nullable(),
    active: z.boolean(),
    /** Whole days from start to end (inactive) or to the collection date (active), at least 1. */
    daysRunning: z.number().int().min(1),
    platforms: z.array(PlatformSchema),
    format: AdFormatSchema,
    /** Ad text without Meta's template placeholders (untrusted), at most 1,000 characters. */
    text: z.string().nullable(),
    title: z.string().nullable(),
    cta: z.string().nullable(),
    ctaType: z.string().nullable(),
    landingDomain: z.string().nullable(),
    /** http/https only. */
    landingUrl: z.string().nullable(),
    /** Versions Meta groups under this ad (collation count), at least 1. */
    versions: z.number().int().min(1),
    /** EU (plus UK) reach from Meta's transparency data; null when absent. */
    euReach: z.number().nullable(),
    reachCountries: z.array(z.object({ country: z.string(), reach: z.number() })),
    ageGenderReach: z.array(
        z.object({ age: z.string(), male: z.number(), female: z.number(), unknown: z.number() }),
    ),
    brandedPartner: z.string().nullable(),
    offers: z.array(OfferCodeSchema),
    angles: z.array(AngleCodeSchema),
    /** Input URL the ad was collected for (search mode), verbatim. */
    inputUrl: z.string().nullable(),
});
export type Ad = z.infer<typeof AdSchema>;

export const COVERAGE_FIELDS = ['text', 'landing', 'cta', 'euReach', 'ageGender', 'endDate', 'platforms'] as const;
export const CoverageFieldSchema = z.enum(COVERAGE_FIELDS);
export type CoverageField = z.infer<typeof CoverageFieldSchema>;

export const DatasetProfileSchema = z.object({
    language: LanguageSchema,
    adCount: z.number().int().min(0),
    advertiserCount: z.number().int().min(0),
    activeCount: z.number().int().min(0),
    coverage: z.record(CoverageFieldSchema, z.number().min(0).max(1)),
});
export type DatasetProfile = z.infer<typeof DatasetProfileSchema>;

export const MODULE_IDS = ['advertisers', 'longevity', 'calendar', 'messaging', 'audience', 'explore'] as const;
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
        political: z.number().int().min(0),
        errors: z.number().int().min(0),
        duplicates: z.number().int().min(0),
    }),
    truncatedByLimit: z.number().int().min(0),
    /** Input URLs for which the scraper returned an error row (private or missing page), verbatim. */
    notFoundSources: z.array(z.string()),
    /** Raw format recognized in the sample. */
    sourceFormat: z.enum(['curious_coder', 'apify']),
    profile: DatasetProfileSchema,
    modules: ModuleAvailabilitySchema,
});
export type QualityReport = z.infer<typeof QualityReportSchema>;

export const REJECT_REASONS = ['empty', 'not-meta-ads', 'too-few-valid-rows', 'too-few-ads'] as const;
export const RejectReasonSchema = z.enum(REJECT_REASONS);
export type RejectReason = z.infer<typeof RejectReasonSchema>;

export interface AcceptedResult {
    status: 'accepted';
    ads: Ad[];
    quality: QualityReport;
}

export interface RejectedResult {
    status: 'rejected';
    reason: RejectReason;
    /** English, self-explanatory, quotes the value found and the threshold. */
    message: string;
    details: Record<string, number>;
}

export type ValidationResult = AcceptedResult | RejectedResult;
