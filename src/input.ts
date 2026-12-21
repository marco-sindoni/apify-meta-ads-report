import { z } from 'zod';

const LOCATION_REQUIRED = '"location" is required when "searchTerms" is given, e.g. "Bergamo, Italy".';
const SOURCE_REQUIRED =
    'Provide either "datasetId" (an existing Google Maps Scraper dataset), ' +
    'or "searchTerms" and "location" to search Google Maps, e.g. ["gym"] and "Bergamo, Italy".';
const QUESTION_MAX_LENGTH = 500;
const QUESTION_TOO_LONG = `"question" must be at most ${QUESTION_MAX_LENGTH} characters: shorten it to one clear request.`;
const MAX_PLACES_RANGE = '"maxPlaces" must be a whole number from 10 to 1000.';

/** Blank strings count as missing, so an empty console field behaves like an omitted one. */
const optionalText = (field: string) =>
    z.preprocess(
        (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
        z
            .string({ error: `"${field}" must be text.` })
            .trim()
            .optional(),
    );

/** Trims, drops empty terms and case-insensitive duplicates, keeping the first spelling (FR-003). */
function cleanTerms(terms: string[]): string[] {
    const seen = new Set<string>();
    const result: string[] = [];
    for (const term of terms.map((t) => t.trim())) {
        const key = term.toLowerCase();
        if (term === '' || seen.has(key)) continue;
        seen.add(key);
        result.push(term);
    }
    return result;
}

/** Actor input, mirrors .actor/input_schema.json. */
export const ActorInputSchema = z
    .object({
        question: optionalText('question').refine((q) => q === undefined || q.length <= QUESTION_MAX_LENGTH, {
            error: QUESTION_TOO_LONG,
        }),
        searchTerms: z
            .array(z.string({ error: '"searchTerms" must be a list of texts, e.g. ["gym"].' }), {
                error: '"searchTerms" must be a list of texts, e.g. ["gym"].',
            })
            .transform(cleanTerms)
            .optional(),
        location: optionalText('location'),
        maxPlaces: z
            .number({ error: MAX_PLACES_RANGE })
            .int({ error: MAX_PLACES_RANGE })
            .min(10, { error: MAX_PLACES_RANGE })
            .max(1000, { error: MAX_PLACES_RANGE })
            .default(100),
        datasetId: optionalText('datasetId'),
    })
    .superRefine((input, ctx) => {
        if (input.datasetId) return;
        if (!input.searchTerms?.length) ctx.addIssue({ code: 'custom', message: SOURCE_REQUIRED });
        else if (!input.location) ctx.addIssue({ code: 'custom', message: LOCATION_REQUIRED });
    });

export type ActorInput = z.infer<typeof ActorInputSchema>;

/** Parses the input; throws a ZodError on bad input. Prefer `parseInputOrError` in the pipeline. */
export function parseInput(raw: unknown): ActorInput {
    return ActorInputSchema.parse(raw ?? {});
}

/**
 * Parses the input, turning validation issues into one readable English message an agent can act on
 * (research R8). Never throws.
 */
export function parseInputOrError(raw: unknown): { ok: true; input: ActorInput } | { ok: false; message: string } {
    const result = ActorInputSchema.safeParse(raw ?? {});
    if (result.success) return { ok: true, input: result.data };
    const messages = [...new Set(result.error.issues.map((issue) => issue.message))];
    return { ok: false, message: `Invalid input: ${messages.join(' ')}` };
}
