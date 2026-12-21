import { describe, expect, it } from 'vitest';
import { foreignLanguage } from '../../src/compose/layout/text-language.js';

describe('foreignLanguage (spec 012: every report text in its own language)', () => {
    it.each(['Leads found', 'Relative to the places found', 'Declared hours', 'Score', 'Name', 'Open on Sunday'])(
        'English in an Italian report: %s',
        (text) => expect(foreignLanguage(text, 'it')).toBe('en'),
    );

    it.each(['Farmacie senza sito web', 'Nome', 'Punteggio', 'Fasce scoperte', 'Aperte la domenica'])(
        'Italian in an English report: %s',
        (text) => expect(foreignLanguage(text, 'en')).toBe('it'),
    );

    it.each([
        ['it', 'Lead prioritari'],
        ['it', '{{leads.metrics.leadCount}} lead trovati su {{leads.metrics.placesAnalyzed}} attività'],
        ['it', 'Top {{density.params.topK}} zone'],
        ['it', 'Rating medio'],
        ['it', 'Zone sotto-servite'],
        ['en', 'Restaurants without a website'],
        ['en', 'Top pick: La Pergola is open late'],
        ['en', 'Pizza places to call'],
        ['it', ''],
        ['it', '{{hours.metrics.topBand}}'],
    ])('%s report, own language or loanwords: %s', (language, text) => {
        expect(foreignLanguage(text, language)).toBeUndefined();
    });

    it('languages without a lexicon: only English leaks are told apart', () => {
        expect(foreignLanguage('Restaurants without a website', 'es')).toBe('en');
        expect(foreignLanguage('Restaurantes sin sitio web', 'es')).toBeUndefined();
        expect(foreignLanguage('Restaurants without a website', 'en-GB')).toBeUndefined();
    });
});
