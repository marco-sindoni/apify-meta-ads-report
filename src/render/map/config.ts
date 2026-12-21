/** Map background switch from the actor environment (spec 014 FR-006, FR-007, research R9). */
import type { MapConfig } from '../types.js';

export const MAP_ENV = { switch: 'REPORT_MAP_TILES' } as const;

/** Variables of the former Geoapify background (spec 005): ignored, named in the log only. */
export const RETIRED_MAP_ENV = ['GEOAPIFY_API_KEY', 'REPORT_MAP_USAGE_TOKEN', 'REPORT_MAP_DAILY_CREDITS'] as const;

export interface MapConfigResult {
    config: MapConfig;
    /** Notes for the log: names only, never values. */
    problems: string[];
}

/** On unless the operator wrote `off`; any other value turns it off, so a typo never turns on something unexpected. */
export function readMapConfig(env: Record<string, string | undefined>): MapConfigResult {
    const problems: string[] = [];
    const value = (env[MAP_ENV.switch] ?? '').trim().toLowerCase();
    let enabled = value === '' || value === 'on';
    if (!['', 'on', 'off'].includes(value)) {
        enabled = false;
        problems.push(`${MAP_ENV.switch} must be "on" or "off": map background off`);
    }
    for (const name of RETIRED_MAP_ENV) {
        if (env[name] !== undefined) problems.push(`${name} is no longer used and is ignored`);
    }
    return { config: { enabled }, problems };
}
