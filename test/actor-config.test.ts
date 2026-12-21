import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { INPUT_LIMITS, parseInputOrError } from '../src/input.js';
import { EVENTS } from '../src/output/constants.js';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const actor = JSON.parse(read('.actor/actor.json')) as Record<string, unknown>;
const inputSchema = JSON.parse(read('.actor/input_schema.json')) as {
    properties: Record<string, { prefill?: unknown; minimum?: number; maximum?: number }>;
};
const readme = read('README.md');

describe('actor configuration', () => {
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

    it('prefills a small new collection that passes our own input validation', () => {
        expect(prefilled).toMatchObject({
            advertisers: ['https://www.facebook.com/Gymshark'],
            maxAdsPerAdvertiser: 20,
        });
        expect(prefilled).not.toHaveProperty('datasetId');
        expect(parseInputOrError(prefilled)).toMatchObject({ ok: true });
    });

    it('keeps the prefilled ad limit inside the schema bounds', () => {
        const { minimum = 0, maximum = Infinity } = inputSchema.properties.maxAdsPerAdvertiser!;
        expect(prefilled.maxAdsPerAdvertiser).toBeGreaterThanOrEqual(minimum);
        expect(prefilled.maxAdsPerAdvertiser).toBeLessThanOrEqual(maximum);
    });
});

describe('input schema and code agree', () => {
    it('has the same fields, limits, defaults and choices', () => {
        const p = inputSchema.properties as Record<string, Record<string, unknown>>;
        expect(p.advertisers?.maxItems).toBe(INPUT_LIMITS.maxAdvertisers);
        const range = (f: string) => ({ min: p[f]?.minimum, max: p[f]?.maximum, default: p[f]?.default });
        expect(range('maxAdsPerAdvertiser')).toEqual(INPUT_LIMITS.perAdvertiser);
        expect(range('maxAds')).toEqual(INPUT_LIMITS.maxAds);
        const defaults = Object.fromEntries(
            Object.entries(p)
                .filter(([, f]) => 'default' in f)
                .map(([k, f]) => [k, f.default]),
        );
        expect(parseInputOrError({ keyword: 'x' })).toEqual({ ok: true, input: { keyword: 'x', ...defaults } });
        for (const field of ['activeStatus', 'reportLanguage']) {
            for (const value of p[field]?.enum as string[]) {
                expect(parseInputOrError({ keyword: 'x', [field]: value }).ok).toBe(true);
            }
        }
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
        for (const name of ['report.html', 'ads.json']) expect(readme).toContain(`\`${name}\``);
    });

    it('carries no operator setting: those live in docs/sviluppo.md', () => {
        expect(readme).not.toMatch(/REPORT_[A-Z_]+|APIFY_TOKEN/);
    });

    it('has the Privacy section the input schema points to, and the question field points to it', () => {
        expect(readme).toContain('## Privacy');
        expect(JSON.stringify(inputSchema.properties.question)).toContain('Privacy in the README');
    });

    it('keeps the charged events the README describes in step with the code', () => {
        expect(Object.values(EVENTS).sort()).toEqual(['ad-analyzed', 'report']);
        expect(readme).toMatch(/per report and per analyzed ad/);
    });
});
