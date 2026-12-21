import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createResultStore } from '../../src/modules/store.js';
import { MVP_MODULES } from '../../src/modules/index.js';
import { collectData } from '../../src/render/embed.js';
import { reportLocale } from '../../src/render/format.js';
import { CODE_TEXTS, codeLabel, localizeLabels } from '../../src/render/labels.js';
import { localizeNotes, MODULE_NOTE_TEXTS } from '../../src/render/module-notes.js';
import { curious, makeAd, qualityFor } from '../modules/helpers.js';
import { catalog } from './helpers.js';

const it_ = reportLocale('it');
const en = reportLocale('en');

describe('codes in the report language', () => {
    it('has the same codes in both languages, all with a text', () => {
        for (const kind of ['offer', 'angle', 'format', 'platform', 'gender'] as const) {
            expect(Object.keys(CODE_TEXTS.it[kind]).sort()).toEqual(Object.keys(CODE_TEXTS.en[kind]).sort());
            for (const text of [...Object.values(CODE_TEXTS.it[kind]), ...Object.values(CODE_TEXTS.en[kind])])
                expect(text).toBeTruthy();
        }
    });

    it('translates codes, lists of codes, countries and the buttons of Meta', () => {
        const row = { offers: 'percentDiscount, freeShipping', format: 'carousel', country: 'DE', cta: 'Shop now' };
        expect(localizeLabels('explore.ads', [row], it_)).toEqual([
            {
                offers: 'Sconto percentuale, Spedizione gratuita',
                format: 'Carosello',
                country: 'Germania',
                cta: 'Acquista ora',
            },
        ]);
        expect(localizeLabels('explore.ads', [row], en)).toEqual([
            { offers: 'Percent discount, Free shipping', format: 'Carousel', country: 'Germany', cta: 'Shop now' },
        ]);
    });

    it('shows an unknown code as it is', () => {
        expect(codeLabel('offer', 'constructor', it_)).toBe('constructor');
        expect(codeLabel('cta', 'Something new', it_)).toBe('Something new');
        expect(codeLabel('country', 'nowhere', it_)).toBe('nowhere');
    });

    it('never touches scraped columns, even when they look like a code', () => {
        const row = { advertiser: 'percentDiscount', text: 'video', domain: 'price', label: { untrusted: 'video' } };
        expect(localizeLabels('explore.ads', [row], it_)).toEqual([row]);
    });

    it('translates every button found in the real rows', () => {
        const buttons = new Set(curious().ads.flatMap((a) => (a.cta ? [a.cta] : [])));
        expect(buttons.size).toBeGreaterThan(2);
        for (const cta of buttons) expect(codeLabel('cta', cta, it_), cta).not.toBe(cta);
    });

    it('leaves no code in the data of any module, in Italian', () => {
        const { ads, quality } = curious('it');
        const store = createResultStore();
        for (const m of MVP_MODULES) catalog.run({ module: m.id }, ads, quality, store);
        for (const groupBy of ['format', 'platform', 'offer', 'angle', 'cta'])
            catalog.run({ module: 'explore', params: { groupBy }, as: `by${groupBy}` }, ads, quality, store);
        const codes = Object.values(CODE_TEXTS.en).flatMap((texts) => Object.keys(texts));
        // Codes that are also Italian words or names shown as they are.
        const same = new Set(['video']);
        for (const [key, rows] of Object.entries(collectData(store.keys(), store, it_))) {
            if (!Array.isArray(rows) || key.endsWith('.matches')) continue;
            for (const row of rows as Record<string, unknown>[]) {
                for (const [column, value] of Object.entries(row)) {
                    if (typeof value !== 'string' || ['key', 'kind', 'code', 'text', 'advertiser'].includes(column))
                        continue;
                    for (const part of value.split(', '))
                        expect(codes.includes(part) && !same.has(part), `${key}.${column}: ${part}`).toBe(false);
                }
            }
        }
    });
});

describe('module notes in the report language', () => {
    const dir = fileURLToPath(new URL('../../src/modules/', import.meta.url));
    const sources = readdirSync(dir, { recursive: true, encoding: 'utf8' })
        .filter((f) => f.endsWith('.ts'))
        .map((f) => readFileSync(`${dir}${f}`, 'utf8'))
        .join('\n');
    const codes = new Set([...sources.matchAll(/code: '([a-z-]+)',\s*message/g)].map((m) => m[1]!));

    it('has an Italian text for every note code the modules write', () => {
        expect(codes.size).toBeGreaterThan(10);
        for (const code of codes) expect(MODULE_NOTE_TEXTS.it![code], code).toBeTruthy();
    });

    it('fills the numbers in the locale; unknown codes and English keep the module message', () => {
        const notes = [
            { code: 'ads-without-text', message: '1234 ads have no readable text.', values: { count: 1234 } },
            { code: 'unknown', message: 'kept' },
        ];
        expect(localizeNotes(notes, it_)).toEqual([
            { ...notes[0], message: MODULE_NOTE_TEXTS.it!['ads-without-text']!.replace('{count}', '1.234') },
            notes[1],
        ]);
        expect(localizeNotes(notes, en)).toEqual(notes);
    });

    it('leaves no value unfilled in the notes of real runs', () => {
        const ads = [...curious().ads, makeAd({ text: null }), makeAd({ startDate: '2020-01-01' })];
        const store = createResultStore();
        const quality = qualityFor(ads);
        for (const m of MVP_MODULES) catalog.run({ module: m.id }, ads, quality, store);
        catalog.run({ module: 'longevity', params: { minDays: 3000 }, as: 'none' }, ads, quality, store);
        catalog.run({ module: 'explore', params: { groupBy: 'offer' }, as: 'offers' }, ads, quality, store);
        const keys = store.keys().filter((k) => k.endsWith('.notes'));
        const messages = Object.values(collectData(keys, store, it_)).flatMap((n) =>
            (n as { message: string }[]).map((x) => x.message),
        );
        expect(messages.length).toBeGreaterThan(5);
        for (const m of messages) expect(m).not.toMatch(/\{\w+\}|\b(ads|have|the)\b/);
    });
});
