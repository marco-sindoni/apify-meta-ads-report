import { describe, expect, it } from 'vitest';
import { foreignLanguage } from '../../src/compose/layout/text-language.js';

describe('foreignLanguage (spec 012: every report text in its own language)', () => {
    it.each(['Ads found', 'Relative to the ads found', 'Longest running ads', 'Share', 'Name', 'Women and men'])(
        'English in an Italian report: %s',
        (text) => expect(foreignLanguage(text, 'it')).toBe('en'),
    );

    it.each(['Annunci senza offerta', 'Nome', 'Copertura', 'Inserzionisti a confronto', 'In corso da un mese'])(
        'Italian in an English report: %s',
        (text) => expect(foreignLanguage(text, 'en')).toBe('it'),
    );

    it.each([
        ['it', 'Panoramica competitor'],
        ['it', '{{longevity.metrics.activeAds}} annunci su {{advertisers.metrics.adsAnalyzed}}'],
        ['it', 'Top {{longevity.params.topK}} per durata'],
        ['it', 'Rating medio'],
        ['it', 'Video e caroselli'],
        ['en', 'Ads without an offer'],
        ['en', 'Top pick: La Pergola is open late'],
        ['en', 'Brands to watch'],
        ['it', ''],
        ['it', '{{longevity.metrics.activeAds}}'],
    ])('%s report, own language or loanwords: %s', (language, text) => {
        expect(foreignLanguage(text, language)).toBeUndefined();
    });

    it('languages without a lexicon: only English leaks are told apart', () => {
        expect(foreignLanguage('Restaurants without a website', 'es')).toBe('en');
        expect(foreignLanguage('Restaurantes sin sitio web', 'es')).toBeUndefined();
        expect(foreignLanguage('Restaurants without a website', 'en-GB')).toBeUndefined();
    });
});
