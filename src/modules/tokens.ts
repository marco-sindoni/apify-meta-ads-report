/** Size cap (estimated tokens) of the whole catalog description for the composer; six modules measure about 3,600. */
export const CATALOG_TOKEN_CAP = 4500;

/**
 * Conservative token estimate of a value as JSON: ceil(characters / 3) (research R4).
 * JSON and English text usually run at 3.5-4 characters per token, so this overestimates.
 */
export function estimateTokens(value: unknown): number {
    const json = JSON.stringify(value);
    return json === undefined ? 0 : Math.ceil(json.length / 3);
}

/** Size cap (estimated tokens) of the composer package of one run with default settings. */
export const COMPOSER_TOKEN_CAP = 2500;
