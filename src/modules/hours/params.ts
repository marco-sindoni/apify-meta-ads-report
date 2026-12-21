import { z } from 'zod';
import { CategoriesParamSchema, TOP_K_DESCRIPTION } from '../shared.js';
import { HOURS } from './config.js';

/** Settings of the hours module (data-model.md HoursParams); `{}` gives the defaults. */
export const HoursParamsSchema = z
    .strictObject({
        categories: CategoriesParamSchema,
        days: z
            .array(z.number().int().min(0).max(6))
            .max(7)
            .default([])
            .refine((days) => new Set(days).size === days.length, { message: 'days must not repeat' })
            .describe('Only rank bands on these days, 0 = Monday ... 6 = Sunday; empty = all'),
        fromHour: z.number().int().min(0).max(23).default(0).describe('Only rank bands from this hour'),
        toHour: z.number().int().min(1).max(24).default(24).describe('Only rank bands before this hour'),
        topK: z.number().int().min(1).max(25).default(HOURS.DEFAULT_TOP_K).describe(TOP_K_DESCRIPTION),
    })
    .refine((p) => p.fromHour < p.toHour, { message: 'fromHour must be before toHour', path: ['toHour'] });
export type HoursParams = z.infer<typeof HoursParamsSchema>;
