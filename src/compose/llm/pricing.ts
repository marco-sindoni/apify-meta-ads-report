/** Models used through OpenRouter and their prices in dollars per million tokens (research R3, 2026-12-13). */
export const PRIMARY_MODEL = 'anthropic/claude-haiku-5.5';
export const FALLBACK_MODEL = 'deepseek/deepseek-v4.1-flash';

export const MODEL_PRICES: Readonly<Record<string, { input: number; output: number }>> = Object.freeze({
    [PRIMARY_MODEL]: { input: 0.1, output: 0.5 },
    [FALLBACK_MODEL]: { input: 0.14, output: 0.42 },
});

/** Cost estimate when the response carries no cost; unknown models are priced as the most expensive known one. */
export function estimateCost(model: string, inputTokens: number, outputTokens: number): number {
    const known = Object.entries(MODEL_PRICES).find(([id]) => model === id || model.startsWith(`${id}`));
    const price = known?.[1] ?? {
        input: Math.max(...Object.values(MODEL_PRICES).map((p) => p.input)),
        output: Math.max(...Object.values(MODEL_PRICES).map((p) => p.output)),
    };
    return (inputTokens * price.input + outputTokens * price.output) / 1_000_000;
}
