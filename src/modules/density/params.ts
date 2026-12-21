import { z } from 'zod';
import { CategoriesParamSchema, TOP_K_DESCRIPTION } from '../shared.js';
import { DENSITY } from './config.js';

/** Settings of the density module (data-model.md DensityParams); `{}` gives the defaults. */
export const DensityParamsSchema = z.strictObject({
    categories: CategoriesParamSchema,
    cellSizeMeters: z
        .number()
        .int()
        .min(DENSITY.MIN_CELL_SIZE)
        .max(DENSITY.MAX_CELL_SIZE)
        .optional()
        .describe('Side of the square zones in meters; omit for automatic'),
    topK: z.number().int().min(1).max(25).default(DENSITY.DEFAULT_TOP_K).describe(TOP_K_DESCRIPTION),
});
export type DensityParams = z.infer<typeof DensityParamsSchema>;
