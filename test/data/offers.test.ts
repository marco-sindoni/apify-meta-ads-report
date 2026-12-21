import { describe, expect, it } from 'vitest';
import { detectAngles, detectOffers } from '../../src/data/offers.js';
import type { AngleCode, OfferCode } from '../../src/data/types.js';

describe('offers in ad texts', () => {
    it.each<[string, OfferCode[]]>([
        ['Materassi scontati: -50% solo oggi', ['percentDiscount', 'limitedTime']],
        ['Materasso memory al 50% del prezzo originale', ['percentDiscount']],
        ['A partire da 498€, anche a rate: 20,75€/mese', ['priceShown', 'installments']],
        ['Il topper a 99€', ['priceShown']],
        ['Spedizione gratuita e 100 notti di prova', ['freeShipping', 'freeTrial']],
        ['Usa il codice SLEEP10', ['promoCode']],
        ['Get 20% off with code FIT20. Ends tonight', ['percentDiscount', 'promoCode', 'limitedTime']],
        ['Free shipping on orders over $75', ['priceShown', 'freeShipping']],
        ['Envío gratis en tu pedido', ['freeShipping']],
        ['Kostenloser Versand und Garantie', ['freeShipping', 'guarantee']],
        ['Livraison offerte', ['freeShipping']],
        ['Just dropped: the new training set', ['newArrival']],
    ])('%s', (text, expected) => {
        expect(detectOffers(text).sort()).toEqual([...expected].sort());
    });

    it.each([
        'Track your heart rate at a rate of your choice',
        'Our dress code is comfort',
        'Il nostro codice etico',
        'Show up. Put the work in. Repeat',
        'Lighter by 10 kg',
    ])('finds no offer in: %s', (text) => expect(detectOffers(text)).toEqual([]));

    it('does not read a percentage as a deadline', () => {
        expect(detectOffers('Sconti fino al 60%')).toEqual(['percentDiscount']);
        expect(detectOffers('Promo valida fino al 24 dicembre')).toEqual(['limitedTime']);
    });
});

describe('message angles', () => {
    it.each<[string, AngleCode[]]>([
        ['Loved by 10k happy customers', ['socialProof']],
        ['Hurry, selling fast!', ['convenience', 'urgency']],
        ['Made in Italy, materiali certificati', ['quality']],
        ['Cotone riciclato e sostenibile', ['sustainability']],
        ['The ideal greasy breakfast, link in bio, green leggings', []],
        ['Materasso da 10 kg', []],
    ])('%s', (text, expected) => {
        expect(detectAngles(text).sort()).toEqual([...expected].sort());
    });
});
