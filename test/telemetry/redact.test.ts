import { describe, expect, it } from 'vitest';
import { redact, redactDeep } from '../../src/telemetry/index.js';

describe('redact (spec 013 FR-005, research R8, SC-003)', () => {
    it.each([
        ['scrivimi a mario.rossi@gmail.com', 'scrivimi a [email]'],
        ['email MARIO.ROSSI@EXAMPLE.IT please', 'email [email] please'],
        ['contatti: anna_b+lead@studio-legale.co.uk', 'contatti: [email]'],
        ['chiama il +39 333 123 4567', 'chiama il [phone]'],
        ['tel 3331234567 dopo le 18', 'tel [phone] dopo le 18'],
        ['numero fisso 02-1234567', 'numero fisso [phone]'],
        ['ufficio 02 1234 5678', 'ufficio [phone]'],
        ['call (212) 555-0199 now', 'call [phone] now'],
        ['ring +1 212 555 0199', 'ring [phone]'],
        ['phone 212.555.0199', 'phone [phone]'],
        ['+44 20 7946 0958 is my office', '[phone] is my office'],
        ['vedi https://www.example.com/path?a=1&b=2', 'vedi [link example.com]'],
        ['site www.mio-negozio.it/offerte', 'site [link mio-negozio.it]'],
        ['http://shop.test:8080/x?token=abc', '[link shop.test]'],
        ['due righe\ncon\ttab\u0000e nul', 'due righe con tab e nul'],
        ['a\u2028b', 'a b'],
    ])('%s', (input, expected) => {
        expect(redact(input)).toBe(expected);
    });

    it.each([
        'ristoranti con almeno 1.000 recensioni e voto sotto 4,5',
        'restaurants with at least 1,000 reviews and rating under 4.5',
        'CAP 20121 20122 e 20123',
        'confronto 2024 2025',
        'bar aperti dopo le 22:30',
        'farmacie 24h a Milano',
        'top 10 20 30 50 posti',
        'zone con meno di 3 palestre per 10.000 abitanti',
        'Where should I open a new gym in Bergamo?',
    ])('keeps "%s" as it is', (text) => {
        expect(redact(text)).toBe(text);
    });

    it('cuts long text to 500 characters', () => {
        const out = redact('x'.repeat(800));
        expect(out).toHaveLength(500);
        expect(out.endsWith('…')).toBe(true);
    });

    it('redacts every string inside settings', () => {
        expect(
            redactDeep({ categories: ['call 3331234567'], nested: { note: 'a@b.it' }, n: 4, ok: true, none: null }),
        ).toEqual({ categories: ['call [phone]'], nested: { note: '[email]' }, n: 4, ok: true, none: null });
    });
});
