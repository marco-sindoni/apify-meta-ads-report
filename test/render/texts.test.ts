import { describe, expect, it } from 'vitest';
import { noteBaseMessage } from '../../src/compose/notes.js';
import { USER_NOTE_CODES } from '../../src/compose/types.js';
import { fillText, NOTE_TEXTS, PAGE_TEXT_KEYS, PAGE_TEXTS } from '../../src/render/texts.js';

const DIGIT = /\p{Nd}/u;

describe('fixed page texts (FR-013)', () => {
    it('exist in Italian and English for every key, without digits', () => {
        for (const lang of ['it', 'en'] as const) {
            for (const key of PAGE_TEXT_KEYS) {
                const text = PAGE_TEXTS[lang][key];
                expect(text, `${lang} ${key}`).toBeTruthy();
                expect(DIGIT.test(text), `${lang} ${key}`).toBe(false);
            }
            expect(Object.keys(PAGE_TEXTS[lang]).sort()).toEqual([...PAGE_TEXT_KEYS].sort());
        }
    });
    it('use the same placeholders in both languages', () => {
        const names = (t: string) => [...t.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
        for (const key of PAGE_TEXT_KEYS) expect(names(PAGE_TEXTS.it[key])).toEqual(names(PAGE_TEXTS.en[key]));
    });
    it('cover every note code, and English matches the composer messages', () => {
        for (const code of USER_NOTE_CODES) {
            expect(NOTE_TEXTS.it[code]).toBeTruthy();
            expect(NOTE_TEXTS.en[code]).toBe(noteBaseMessage(code));
            expect(DIGIT.test(NOTE_TEXTS.it[code])).toBe(false);
        }
    });
    it('fills named values and leaves unknown ones', () => {
        expect(fillText('Page {page} of {pages}', { page: '2', pages: '5' })).toBe('Page 2 of 5');
        expect(fillText('{x} and {y}', { x: 'a' })).toBe('a and {y}');
    });
});
