import { z } from 'zod';
import type { Place } from '../data/types.js';

/** Category filter shared by the modules (leads, density): same schema, so structured output gets one. */
export const CategoriesParamSchema = z
    .array(z.string().trim().min(1).max(80))
    .max(10)
    .default([])
    .describe('Only places with one of these categories (primary or additional, case-insensitive); empty = all');

/** Description of `topK`, identical in every module so the structured output schema has a single entry. */
export const TOP_K_DESCRIPTION = 'Rows in the selection for the composer';

/** Lower-cased set of the wanted categories. */
export const categorySet = (categories: readonly string[]): ReadonlySet<string> =>
    new Set(categories.map((c) => c.toLowerCase()));

/** True when the place has one of the wanted categories (primary or additional); an empty set matches all. */
export function matchesCategories(p: Place, wanted: ReadonlySet<string>): boolean {
    if (wanted.size === 0) return true;
    return [p.category, ...p.categories].some((c) => wanted.has(c.trim().toLowerCase()));
}
