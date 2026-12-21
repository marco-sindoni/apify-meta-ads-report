import { describe, expect, it } from 'vitest';
import { dayIndex } from '../../src/data/hours/days.js';
import { parseDayHours, parseWeekHours, parseWeekHoursDetailed } from '../../src/data/index.js';
import { detectDatasetLanguage, detectRowLanguage } from '../../src/data/language.js';
import { RawPlaceSchema } from '../../src/data/raw-schema.js';
import type { DayHours } from '../../src/data/types.js';
import { milanoRows, newYorkRows } from './helpers.js';

const h = (hh: number, mm = 0) => hh * 60 + mm;
const open = (...ranges: Array<[number, number]>): DayHours => ({
    status: 'open',
    intervals: ranges.map(([start, end]) => ({ start, end })),
});
const IT_DAYS = ['lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'domenica'];

/** Italian week in scraper order (Sunday first), with per-day overrides by index 0 = Monday. */
function itWeek(base: string, overrides: Record<number, string> = {}) {
    const order = [6, 0, 1, 2, 3, 4, 5];
    return order.map((i) => ({ day: IT_DAYS[i] as string, hours: overrides[i] ?? base }));
}

describe('day names (T014)', () => {
    it('maps Italian names with and without accents', () => {
        expect(IT_DAYS.map(dayIndex)).toEqual([0, 1, 2, 3, 4, 5, 6]);
        expect(['lunedi', 'martedi', 'mercoledi', 'giovedi', 'venerdi'].map(dayIndex)).toEqual([0, 1, 2, 3, 4]);
    });

    it('maps English names', () => {
        expect(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map(dayIndex)).toEqual([
            0, 1, 2, 3, 4, 5, 6,
        ]);
    });

    it('is case-insensitive and ignores surrounding spaces', () => {
        expect(dayIndex('LUNEDÌ')).toBe(0);
        expect(dayIndex(' monday ')).toBe(0);
        expect(dayIndex('Domenica')).toBe(6);
    });

    it('returns null for unknown names', () => {
        expect(dayIndex('Montag')).toBeNull();
        expect(dayIndex('')).toBeNull();
        expect(dayIndex('lun')).toBeNull();
    });
});

describe('single-day parsing (T015)', () => {
    it.each<[string, 'it' | 'en', DayHours]>([
        ['08:30 to 19:30', 'it', open([h(8, 30), h(19, 30)])],
        ['12 to 15, 19 to 23', 'it', open([h(12), h(15)], [h(19), h(23)])],
        ['18 to 00', 'it', open([h(18), 1440])],
        ['Chiuso', 'it', { status: 'closed' }],
        ['Closed', 'en', { status: 'closed' }],
        ['Aperto 24 ore su 24', 'it', { status: 'open24h' }],
        ['Open 24 hours', 'en', { status: 'open24h' }],
        ['12–14', 'it', open([h(12), h(14)])],
        ['12-14', 'it', open([h(12), h(14)])],
        ['12—14', 'it', open([h(12), h(14)])],
        ['12:30–14:30', 'it', open([h(12, 30), h(14, 30)])],
        ['11 AM to 9:30 PM', 'en', open([h(11), h(21, 30)])],
        ['12 PM to 12 AM', 'en', open([h(12), 1440])],
        ['7:30 AM to 4 PM', 'en', open([h(7, 30), h(16)])],
        ['11:30 AM–2:30 PM, 5:30–10 PM', 'en', open([h(11, 30), h(14, 30)], [h(17, 30), h(22)])],
        // Real scraper output puts U+202F (narrow no-break space) before AM/PM; a start without
        // AM/PM takes the end's.
        ['12 to 10\u202fPM', 'en', open([h(12), h(22)])],
        ['4:30 to 9:30\u202fPM', 'en', open([h(16, 30), h(21, 30)])],
        ['11:30\u202fAM to 3\u202fPM, 4:30 to 10\u202fPM', 'en', open([h(11, 30), h(15)], [h(16, 30), h(22)])],
        ['00 to 00', 'it', { status: 'open24h' }],
        ['chiuso', 'it', { status: 'closed' }],
    ])('%s (%s)', (text, language, expected) => {
        expect(parseDayHours(text, language)).toEqual(expected);
    });

    it('splits an interval that crosses midnight', () => {
        expect(parseDayHours('18 to 02', 'it')).toEqual({
            status: 'overnight',
            intervals: [{ start: h(18), end: 1440 }],
            nextDay: [{ start: 0, end: h(2) }],
        });
        expect(parseDayHours('6 PM to 2 AM', 'en')).toEqual({
            status: 'overnight',
            intervals: [{ start: h(18), end: 1440 }],
            nextDay: [{ start: 0, end: h(2) }],
        });
        expect(parseDayHours('12 to 15, 19 to 02', 'it')).toEqual({
            status: 'overnight',
            intervals: [
                { start: h(12), end: h(15) },
                { start: h(19), end: 1440 },
            ],
            nextDay: [{ start: 0, end: h(2) }],
        });
    });

    it.each([
        'Su prenotazione',
        '25 to 26',
        '12:75 to 14',
        '12 to',
        '',
        '<script>alert(1)</script>',
        'Closed',
        '13 PM to 2 PM',
    ])('marks %j as unknown and keeps the raw text (Italian)', (text) => {
        expect(parseDayHours(text, 'it')).toEqual({ status: 'unknown', raw: text });
    });

    it('accepts keywords of both languages when the language is unsupported', () => {
        expect(parseDayHours('Chiuso', 'unsupported')).toEqual({ status: 'closed' });
        expect(parseDayHours('Open 24 hours', 'unsupported')).toEqual({ status: 'open24h' });
        expect(parseDayHours('09 to 13', 'unsupported')).toEqual(open([h(9), h(13)]));
    });
});

describe('Milano opening hours (SC-002, T016)', () => {
    const rows = milanoRows();
    const main = new Set<string>();
    const service = new Set<string>();
    for (const row of rows) {
        for (const e of (row.openingHours ?? []) as Array<{ hours: string }>) main.add(e.hours);
        const extra = (row.additionalOpeningHours ?? {}) as Record<string, Array<{ hours: string }>>;
        for (const list of Object.values(extra)) for (const e of list) service.add(e.hours);
    }

    it('has the 106 distinct opening-hours texts the spec refers to', () => {
        expect(main.size).toBe(106);
    });

    it('parses every distinct text without unknown', () => {
        const unknown = [...main, ...service].filter((t) => parseDayHours(t, 'it').status === 'unknown');
        expect(unknown).toEqual([]);
    });

    it('parses every Milano week without unknown days', () => {
        for (const row of rows) {
            const entries = (row.openingHours ?? []) as Array<{ day: string; hours: string }>;
            if (entries.length === 0) continue;
            const week = parseWeekHours(entries, 'it');
            expect(week.filter((d) => d.status === 'unknown')).toEqual([]);
        }
    });
});

describe('week parsing (T017)', () => {
    it('orders days Monday first regardless of input order', () => {
        const week = parseWeekHours(itWeek('09 to 13', { 6: 'Chiuso' }), 'it');
        expect(week).toHaveLength(7);
        expect(week[0]).toEqual(open([h(9), h(13)]));
        expect(week[6]).toEqual({ status: 'closed' });
    });

    it('spills Friday 18 to 02 into Saturday', () => {
        const week = parseWeekHours(itWeek('09 to 13', { 4: '18 to 02' }), 'it');
        expect(week[4]).toEqual(open([h(18), 1440]));
        expect(week[5]).toEqual(open([0, h(2)], [h(9), h(13)]));
    });

    it('spills Sunday into Monday', () => {
        const week = parseWeekHours(itWeek('09 to 13', { 6: '18 to 02' }), 'it');
        expect(week[6]).toEqual(open([h(18), 1440]));
        expect(week[0]).toEqual(open([0, h(2)], [h(9), h(13)]));
    });

    it('turns a closed next day into an open day with only the spilled interval', () => {
        const week = parseWeekHours(itWeek('09 to 13', { 4: '18 to 02', 5: 'Chiuso' }), 'it');
        expect(week[5]).toEqual(open([0, h(2)]));
    });

    it('leaves open24h and unknown next days unchanged', () => {
        const a = parseWeekHours(itWeek('09 to 13', { 4: '18 to 02', 5: 'Aperto 24 ore su 24' }), 'it');
        expect(a[5]).toEqual({ status: 'open24h' });
        const b = parseWeekHours(itWeek('09 to 13', { 4: '18 to 02', 5: 'Su prenotazione' }), 'it');
        expect(b[5]).toEqual({ status: 'unknown', raw: 'Su prenotazione' });
    });

    it('merges a spill that overlaps the next day', () => {
        const week = parseWeekHours(itWeek('00:30 to 03', { 4: '18 to 02' }), 'it');
        expect(week[5]).toEqual(open([0, h(3)]));
    });

    it('marks missing days as unknown', () => {
        const entries = itWeek('09 to 13').filter((e) => e.day !== 'mercoledì' && e.day !== 'domenica');
        const week = parseWeekHours(entries, 'it');
        expect(week[2]).toEqual({ status: 'unknown', raw: '' });
        expect(week[6]).toEqual({ status: 'unknown', raw: '' });
        expect(week[0]).toEqual(open([h(9), h(13)]));
    });

    it('keeps the last occurrence of a repeated day and reports it', () => {
        const entries = [...itWeek('09 to 13'), { day: 'lunedì', hours: 'Chiuso' }];
        const { week, repeatedDays } = parseWeekHoursDetailed(entries, 'it');
        expect(week[0]).toEqual({ status: 'closed' });
        expect(repeatedDays).toEqual([0]);
    });

    it('ignores entries with unknown day names', () => {
        const entries = [
            ...itWeek('09 to 13').filter((e) => e.day !== 'sabato'),
            { day: 'Samstag', hours: '09 to 13' },
        ];
        expect(parseWeekHours(entries, 'it')[5]).toEqual({ status: 'unknown', raw: '' });
    });

    it('parses the New York fixture without unknown days', () => {
        const rows = newYorkRows();
        const withHours = rows.filter((r) => Array.isArray(r.openingHours) && r.openingHours.length > 0);
        expect(withHours.length).toBeGreaterThan(90);
        for (const row of withHours) {
            const week = parseWeekHours(row.openingHours as Array<{ day: string; hours: string }>, 'en');
            expect(week.filter((d) => d.status === 'unknown')).toEqual([]);
        }
        // 5 PM to 3 AM every day but a closed Tuesday: the Monday night spills into Tuesday.
        const korean = rows.find((r) => r.placeId === 'ChIJVfOiraVhwokRASKpovthVP8');
        const week = parseWeekHours(korean?.openingHours as Array<{ day: string; hours: string }>, 'en');
        expect(week[0]).toEqual(open([0, h(3)], [h(17), 1440]));
        expect(week[1]).toEqual(open([0, h(3)]));
        expect(week[2]).toEqual(open([h(17), 1440]));
        expect(week[3]).toEqual(open([0, h(3)], [h(17), 1440]));
    });
});

describe('language detection (T021)', () => {
    const parse = (row: unknown) => RawPlaceSchema.parse(row);

    it('uses the language field', () => {
        const [row] = milanoRows();
        expect(detectRowLanguage(parse(row))).toBe('it');
        expect(detectRowLanguage(parse({ ...row, language: 'en-GB' }))).toBe('en');
        expect(detectRowLanguage(parse({ ...row, language: 'de' }))).toBe('unsupported');
    });

    it('falls back to the day names when the field is missing', () => {
        const [row] = milanoRows();
        expect(detectRowLanguage(parse({ ...row, language: undefined }))).toBe('it');
        const [en] = newYorkRows();
        expect(detectRowLanguage(parse({ ...en, language: null }))).toBe('en');
        expect(detectRowLanguage(parse({ ...row, language: undefined, openingHours: [] }))).toBeNull();
    });

    it('takes the majority of the sample as dataset language', () => {
        const it = milanoRows().map(parse);
        const en = newYorkRows().map(parse);
        expect(detectDatasetLanguage(it)).toBe('it');
        expect(detectDatasetLanguage(en)).toBe('en');
        expect(detectDatasetLanguage([...en.slice(0, 8), ...it.slice(0, 3)])).toBe('en');
        expect(detectDatasetLanguage(it.map((r) => ({ ...r, language: 'de' })))).toBe('unsupported');
        expect(detectDatasetLanguage([])).toBe('unsupported');
    });
});
