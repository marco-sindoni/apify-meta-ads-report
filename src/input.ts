import { z } from 'zod';

/** Actor input (spec 001 FR-001..FR-005), mirrors .actor/input_schema.json. */

const SOURCE_REQUIRED =
    'Provide "advertisers" (1 to 10 Facebook page URLs, e.g. ["https://www.facebook.com/Gymshark"]), ' +
    'or "keyword" (e.g. "running shoes") with an optional "country", or "datasetId" (an existing Meta Ad Library scraper dataset).';
const ADVERTISERS_RANGE = '"advertisers" must list from 1 to 10 Facebook page or Ad Library URLs.';
const ADVERTISER_URL =
    'Each entry of "advertisers" must be a Facebook page URL (https://www.facebook.com/<page>) or a Meta Ad Library URL ' +
    '(https://www.facebook.com/ads/library/?...view_all_page_id=<id>).';
const COUNTRY_FORMAT = '"country" must be a two-letter country code such as "US" or "IT", or "ALL".';
const QUESTION_MAX_LENGTH = 500;
const QUESTION_TOO_LONG = `"question" must be at most ${QUESTION_MAX_LENGTH} characters: shorten it to one clear request.`;
const PER_ADVERTISER_RANGE = '"maxAdsPerAdvertiser" must be a whole number from 10 to 200.';
const MAX_ADS_RANGE = '"maxAds" must be a whole number from 20 to 500.';
const KEYWORD_MAX_LENGTH = 100;

export const INPUT_LIMITS = Object.freeze({
    maxAdvertisers: 10,
    perAdvertiser: { min: 10, max: 200, default: 50 },
    maxAds: { min: 20, max: 500, default: 100 },
    /** Ads read at most from an existing dataset (FR-002). */
    datasetMaxAds: 1000,
});

/** Blank strings count as missing, so an empty console field behaves like an omitted one. */
const optionalText = (field: string) =>
    z.preprocess(
        (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
        z
            .string({ error: `"${field}" must be text.` })
            .trim()
            .optional(),
    );

/** Facebook page or Ad Library URL, https, on facebook.com (no other hosts reach the scraper). */
export function isAdvertiserUrl(value: string): boolean {
    try {
        const url = new URL(value);
        const host = url.hostname.toLowerCase();
        const facebook = host === 'facebook.com' || host.endsWith('.facebook.com');
        return url.protocol === 'https:' && facebook && url.pathname.length > 1;
    } catch {
        return false;
    }
}

/** Accepts plain strings or the console's request-list objects `{ url }`; trims and drops duplicates. */
const advertiserList = z.preprocess(
    (v) =>
        Array.isArray(v)
            ? v
                  .map((e) => (typeof e === 'object' && e !== null && 'url' in e ? (e as { url: unknown }).url : e))
                  .filter((e) => !(typeof e === 'string' && e.trim() === ''))
            : v,
    z
        .array(z.string({ error: ADVERTISER_URL }).trim(), { error: ADVERTISERS_RANGE })
        .transform((urls) => [...new Map(urls.map((u) => [u.replace(/\/+$/, '').toLowerCase(), u])).values()])
        .pipe(
            z
                .array(z.string().refine(isAdvertiserUrl, { error: ADVERTISER_URL }))
                .min(1, { error: ADVERTISERS_RANGE })
                .max(INPUT_LIMITS.maxAdvertisers, { error: ADVERTISERS_RANGE }),
        )
        .optional(),
);

export const ActorInputSchema = z
    .object(
        {
            question: optionalText('question').refine((q) => q === undefined || q.length <= QUESTION_MAX_LENGTH, {
                error: QUESTION_TOO_LONG,
            }),
            advertisers: advertiserList,
            keyword: optionalText('keyword').refine((k) => k === undefined || k.length <= KEYWORD_MAX_LENGTH, {
                error: `"keyword" must be at most ${KEYWORD_MAX_LENGTH} characters.`,
            }),
            country: optionalText('country')
                .transform((c) => (c === undefined ? 'ALL' : c.toUpperCase()))
                .refine((c) => c === 'ALL' || /^[A-Z]{2}$/.test(c), { error: COUNTRY_FORMAT }),
            datasetId: optionalText('datasetId'),
            maxAdsPerAdvertiser: z
                .number({ error: PER_ADVERTISER_RANGE })
                .int({ error: PER_ADVERTISER_RANGE })
                .min(INPUT_LIMITS.perAdvertiser.min, { error: PER_ADVERTISER_RANGE })
                .max(INPUT_LIMITS.perAdvertiser.max, { error: PER_ADVERTISER_RANGE })
                .default(INPUT_LIMITS.perAdvertiser.default),
            maxAds: z
                .number({ error: MAX_ADS_RANGE })
                .int({ error: MAX_ADS_RANGE })
                .min(INPUT_LIMITS.maxAds.min, { error: MAX_ADS_RANGE })
                .max(INPUT_LIMITS.maxAds.max, { error: MAX_ADS_RANGE })
                .default(INPUT_LIMITS.maxAds.default),
            activeStatus: z
                .enum(['active', 'all'], { error: '"activeStatus" must be "active" or "all".' })
                .default('active'),
            reportLanguage: z.enum(['en', 'it'], { error: '"reportLanguage" must be "en" or "it".' }).default('en'),
        },
        { error: 'The input must be a JSON object.' },
    )
    .superRefine((input, ctx) => {
        if (!input.datasetId && !input.advertisers?.length && !input.keyword) {
            ctx.addIssue({ code: 'custom', message: SOURCE_REQUIRED });
        }
    });

export type ActorInput = z.infer<typeof ActorInputSchema>;

/** Parses the input; throws a ZodError on bad input. Prefer `parseInputOrError` in the pipeline. */
export function parseInput(raw: unknown): ActorInput {
    return ActorInputSchema.parse(raw ?? {});
}

/** Parses the input into one readable English message an agent can act on. Never throws. */
export function parseInputOrError(raw: unknown): { ok: true; input: ActorInput } | { ok: false; message: string } {
    const result = ActorInputSchema.safeParse(raw ?? {});
    if (result.success) return { ok: true, input: result.data };
    const messages = [...new Set(result.error.issues.map((issue) => issue.message))];
    return { ok: false, message: `Invalid input: ${messages.join(' ')}` };
}

/** Ads requested in total by an input: the cap of the run (FR-002). */
export function requestedAds(input: ActorInput): number {
    if (input.datasetId) return INPUT_LIMITS.datasetMaxAds;
    if (input.advertisers?.length) return input.advertisers.length * input.maxAdsPerAdvertiser;
    return input.maxAds;
}
