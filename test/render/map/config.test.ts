import { describe, expect, it } from 'vitest';
import { readMapConfig } from '../../../src/render/map/config.js';

describe('readMapConfig (spec 014 FR-006, FR-007)', () => {
    it('is on by default, and with "on" in any case', () => {
        for (const value of [undefined, '', 'on', ' ON ']) {
            const { config, problems } = readMapConfig(value === undefined ? {} : { REPORT_MAP_TILES: value });
            expect(config).toEqual({ enabled: true });
            expect(problems).toEqual([]);
        }
    });

    it('"off" turns it off', () => {
        expect(readMapConfig({ REPORT_MAP_TILES: 'off' })).toEqual({ config: { enabled: false }, problems: [] });
    });

    it('any other value turns it off with a problem for the log', () => {
        const { config, problems } = readMapConfig({ REPORT_MAP_TILES: 'of' });
        expect(config.enabled).toBe(false);
        expect(problems).toEqual(['REPORT_MAP_TILES must be "on" or "off": map background off']);
    });

    it('the Geoapify variables are ignored and named without their values', () => {
        const { config, problems } = readMapConfig({
            GEOAPIFY_API_KEY: 'secret-key',
            REPORT_MAP_USAGE_TOKEN: 'secret-token',
            REPORT_MAP_DAILY_CREDITS: '2500',
        });
        expect(config.enabled).toBe(true);
        expect(problems).toHaveLength(3);
        expect(problems.join(' ')).not.toMatch(/secret|2500/);
        expect(problems[0]).toBe('GEOAPIFY_API_KEY is no longer used and is ignored');
    });
});
