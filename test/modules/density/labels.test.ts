import { describe, expect, it } from 'vitest';
import { runDensity } from '../../../src/modules/density/index.js';
import { disambiguateLabels, zoneLabel } from '../../../src/modules/density/labels.js';
import type { Zone } from '../../../src/modules/density/schema.js';
import { makePlace, milano, newYork } from '../helpers.js';
import { densityParams } from './helpers.js';

const at = (postalCode: string | null, neighborhood: string | null = null) => makePlace({ postalCode, neighborhood });

describe('zone names (research R6)', () => {
    it('uses the most frequent postal code, with how many others', () => {
        expect(zoneLabel([at('20124'), at('20124'), at('20121')], 'B3')).toBe('20124 +1');
        expect(zoneLabel([at('20124')], 'B3')).toBe('20124');
    });

    it('breaks ties alphabetically and adds the most frequent neighborhood', () => {
        expect(zoneLabel([at('10309', 'Charleston'), at('10308', 'Charleston')], 'A1')).toBe('10308 +1 · Charleston');
    });

    it('falls back to the grid reference without postal code and neighborhood', () => {
        expect(zoneLabel([at(null), at(null)], 'C7')).toBe('C7');
        expect(zoneLabel([at(null, 'Bayside')], 'C7')).toBe('Bayside');
    });

    it('names the fixture zones from the data', () => {
        const zonesOf = (r: ReturnType<typeof milano>) =>
            runDensity(r.places, densityParams(), { profile: r.quality.profile }).tables.zones as Zone[];
        expect(zonesOf(milano()).map((z) => z.label)).toContain('20124');
        expect(zonesOf(newYork()).map((z) => z.label)).toContainEqual(
            expect.stringMatching(/^10309 · Charleston( \([A-Z]+\d+\))?$/),
        );
    });

    it('adds the grid reference to labels shared by several zones', () => {
        const zones = [
            { ref: 'A1', label: '20124 +1' },
            { ref: 'B1', label: '20124 +1' },
            { ref: 'C1', label: '20121' },
            { ref: 'D1', label: 'D1' },
        ];
        disambiguateLabels(zones);
        expect(zones.map((z) => z.label)).toEqual(['20124 +1 (A1)', '20124 +1 (B1)', '20121', 'D1']);
    });
});
