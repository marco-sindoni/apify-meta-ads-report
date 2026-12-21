import type { Place } from '../../../src/data/types.js';
import { DensityParamsSchema, type DensityParams } from '../../../src/modules/density/params.js';
import { fullProfile, makePlace } from '../helpers.js';

export const densityParams = (raw: Partial<DensityParams> = {}): DensityParams => DensityParamsSchema.parse(raw);

export const ctx = { profile: fullProfile() };

/** Meters to degrees near Milan (45.46° N), close enough for building test layouts. */
const M_LAT = 111_320;
const M_LNG = 111_320 * Math.cos((45.46 * Math.PI) / 180);

/** A place `dx`, `dy` meters east and north of a point inside a 1 km grid cell near Milan. */
export function placeAt(dx: number, dy: number, overrides: Partial<Place> = {}): Place {
    const lat0 = (Math.floor((45.46 * M_LAT) / 1000) * 1000 + 500) / M_LAT;
    const lng0 = (Math.floor((9.19 * M_LNG) / 1000) * 1000 + 500) / M_LNG;
    return makePlace({ location: { lat: lat0 + dy / M_LAT, lng: lng0 + dx / M_LNG }, ...overrides });
}

/** `n` places in the 1 km cell at column `col`, row `row` (east and north of the origin cell). */
export function inCell(col: number, row: number, n: number, overrides: Partial<Place> = {}): Place[] {
    return Array.from({ length: n }, (_, i) =>
        placeAt(col * 1000 + i * 30 - 200, row * 1000 + i * 20 - 200, overrides),
    );
}

export const pharmacy = { category: 'Farmacia', categories: ['Farmacia'] };
export const restaurant = { category: 'Ristorante', categories: ['Ristorante'] };
