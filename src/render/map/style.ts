/**
 * Look of the drawn map (spec 014 research R5, R6): colours from the OpenFreeMap Positron style (BSD, derived from
 * CartoDB basemaps), widths per road class, and what each level of detail keeps.
 */

export type Detail = 1 | 2 | 3;
export const DETAILS: readonly Detail[] = [1, 2, 3];

export const COLORS = {
    land: 'rgb(242,243,240)',
    green: 'rgb(226,230,225)',
    wood: 'rgb(220,224,220)',
    water: 'rgb(194,200,202)',
    waterway: 'rgb(186,202,207)',
    casing: 'rgb(213,213,213)',
    road: '#fff',
    minor: 'rgb(250,250,249)',
    minorCasing: 'rgb(224,224,224)',
    rail: 'rgb(214,214,214)',
    label: 'rgb(117,129,145)',
    waterLabel: 'rgb(141,155,165)',
    halo: 'rgb(242,243,240)',
} as const;

/** Road classes drawn, bottom to top. `rank` orders them; `minDetail` is the coarsest detail that keeps them. */
export interface RoadStyle {
    rank: number;
    /** Width of the inner line at zoom 14, in pixels of a display 760 px wide. */
    width: number;
    casing: boolean;
    maxDetail: Detail;
    /** Its name is written along the road at this detail or finer. */
    labelMaxDetail: Detail | 0;
}

export const ROADS: Record<string, RoadStyle> = {
    service: { rank: 0, width: 1.1, casing: false, maxDetail: 1, labelMaxDetail: 0 },
    minor: { rank: 1, width: 2.2, casing: true, maxDetail: 1, labelMaxDetail: 1 },
    tertiary: { rank: 2, width: 3, casing: true, maxDetail: 2, labelMaxDetail: 2 },
    secondary: { rank: 3, width: 3.6, casing: true, maxDetail: 3, labelMaxDetail: 2 },
    primary: { rank: 4, width: 4.2, casing: true, maxDetail: 3, labelMaxDetail: 3 },
    trunk: { rank: 5, width: 4.8, casing: true, maxDetail: 3, labelMaxDetail: 3 },
    motorway: { rank: 6, width: 5.2, casing: true, maxDetail: 3, labelMaxDetail: 3 },
};

/** Road names of minor streets only when the map is close enough to read them. */
export const MINOR_LABEL_MIN_ZOOM = 15;

/** Width of a road at the frame zoom, before the frame scale. */
export const roadWidth = (base: number, zoom: number): number => Math.max(0.6, base * 2 ** ((zoom - 14) * 0.55));

export const WATERWAYS: Record<string, { width: number; maxDetail: Detail }> = {
    river: { width: 1.6, maxDetail: 3 },
    canal: { width: 1.3, maxDetail: 2 },
    stream: { width: 0.7, maxDetail: 1 },
};

export const RAIL_MAX_DETAIL: Detail = 1;

/** Landcover classes drawn as wood; the other drawn classes are green. */
export const WOOD_CLASSES = new Set(['wood', 'forest']);
export const GREEN_CLASSES = new Set(['grass', 'wood', 'forest', 'farmland', 'wetland']);
/** Grass subclasses that are not public green (pitches, flowerbeds) are skipped at detail 2 and 3. */
export const GREEN_FINE_DETAIL_SUBCLASSES = new Set(['garden', 'flowerbed', 'scrub', 'grass', 'meadow']);

/** Place labels: size in display pixels and the coarsest detail that keeps them, in placing order. */
export const PLACES: Record<string, { size: number; maxDetail: Detail; order: number; caps?: boolean }> = {
    city: { size: 15, maxDetail: 3, order: 0 },
    town: { size: 13.5, maxDetail: 3, order: 1 },
    village: { size: 12, maxDetail: 3, order: 2 },
    suburb: { size: 11.5, maxDetail: 3, order: 3, caps: true },
    quarter: { size: 11, maxDetail: 2, order: 4, caps: true },
    neighbourhood: { size: 10.5, maxDetail: 2, order: 5 },
    hamlet: { size: 10, maxDetail: 1, order: 6 },
    island: { size: 11, maxDetail: 2, order: 6 },
};

export const ROAD_LABEL_SIZE = 10;
export const WATER_LABEL_SIZE = 11;

/** Width in CSS pixels at which the report usually shows a map (desktop card); labels and lines are sized for it. */
export const REFERENCE_DISPLAY_WIDTH = 760;

/** Frame pixels per display pixel, never below 1. */
export const frameScale = (frameWidth: number): number => Math.max(1, frameWidth / REFERENCE_DISPLAY_WIDTH);

export const FONT_FAMILY = 'system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif';

/** Heaviest drawing embedded in a report (research R6). */
export const MAX_SVG_BYTES = 700_000;
