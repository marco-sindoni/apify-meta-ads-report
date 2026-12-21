import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseInputOrError } from '../src/input.js';
import { EVENTS } from '../src/output/constants.js';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const actor = JSON.parse(read('.actor/actor.json')) as Record<string, unknown>;
const inputSchema = JSON.parse(read('.actor/input_schema.json')) as {
    properties: Record<string, { prefill?: unknown; minimum?: number; maximum?: number }>;
};
const readme = read('README.md');

describe('actor configuration (spec 010 FR-017)', () => {
    it('caps the memory a customer can choose: the developer pays the platform usage', () => {
        expect(actor).toMatchObject({ minMemoryMbytes: 512, maxMemoryMbytes: 1024, defaultMemoryMbytes: 1024 });
    });
});

describe('Store automated test input', () => {
    // Apify starts every public actor daily with its prefilled input and expects a succeeded run with a
    // non-empty dataset within 5 minutes; three days of failures label it "Under maintenance".
    const prefilled = Object.fromEntries(
        Object.entries(inputSchema.properties)
            .filter(([, field]) => field.prefill !== undefined)
            .map(([name, field]) => [name, field.prefill]),
    );

    it('prefills a small new search that passes our own input validation', () => {
        expect(prefilled).toMatchObject({ searchTerms: ['pizza'], location: 'Bergamo, Italy', maxPlaces: 20 });
        expect(prefilled).not.toHaveProperty('datasetId');
        expect(parseInputOrError(prefilled)).toMatchObject({ ok: true });
    });

    it('keeps the prefilled place limit inside the schema bounds', () => {
        const { minimum = 0, maximum = Infinity } = inputSchema.properties.maxPlaces!;
        expect(prefilled.maxPlaces).toBeGreaterThanOrEqual(minimum);
        expect(prefilled.maxPlaces).toBeLessThanOrEqual(maximum);
    });
});

describe('public README matches the actor (spec 010 FR-014, SC-006)', () => {
    it('describes every input field with its real name', () => {
        for (const field of Object.keys(inputSchema.properties)) expect(readme).toContain(`\`${field}\``);
    });

    it('quotes no input field that does not exist', () => {
        const table = readme.slice(readme.indexOf('## Input'), readme.indexOf('## Output'));
        const quoted = [...table.matchAll(/^\| `(\w+)`\s+\|/gm)].map((m) => m[1]);
        expect(quoted.sort()).toEqual(Object.keys(inputSchema.properties).sort());
    });

    it('names the real outputs', () => {
        for (const name of ['report.html', 'places.json']) expect(readme).toContain(`\`${name}\``);
    });

    it('carries no operator setting: those live in docs/sviluppo.md', () => {
        expect(readme).not.toMatch(/REPORT_[A-Z_]+|GEOAPIFY|APIFY_TOKEN/);
    });

    it('has the Privacy section the input schema points to, and the question field points to it', () => {
        expect(readme).toContain('## Privacy');
        expect(JSON.stringify(inputSchema.properties.question)).toContain('Privacy in the README');
    });

    it('keeps the charged events the README describes in step with the code', () => {
        expect(Object.values(EVENTS).sort()).toEqual(['place-analyzed', 'report']);
        expect(readme).toMatch(/per report and per analyzed place/);
    });
});
