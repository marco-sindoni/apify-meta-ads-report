/** Placeholders in generated text: `{{<data key>}}`, resolved by the renderer (A1.5, spec 005). */
export const PLACEHOLDER_PATTERN = /\{\{\s*([^{}\s]+)\s*\}\}/g;

export function extractPlaceholders(text: string): string[] {
    return [...text.matchAll(PLACEHOLDER_PATTERN)].map((m) => m[1]!);
}

export function stripPlaceholders(text: string): string {
    return text.replace(PLACEHOLDER_PATTERN, '');
}

/** Any decimal digit, in any script. */
export const DIGIT = /\p{Nd}/u;
