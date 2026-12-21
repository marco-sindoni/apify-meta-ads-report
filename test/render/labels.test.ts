import { describe, expect, it } from 'vitest';
import { REASON_LABELS as ZONE_REASONS } from '../../src/modules/density/score.js';
import { REASON_LABELS as HOUR_REASONS } from '../../src/modules/hours/bands.js';
import { FIELD_LABELS, GROUP_LABELS } from '../../src/modules/explore/schema.js';
import { GAP_LABELS } from '../../src/modules/leads/gaps.js';
import { createResultStore } from '../../src/modules/store.js';
import { collectData } from '../../src/render/embed.js';
import { FIXED_LABELS, localizeLabels } from '../../src/render/labels.js';
import type { ReportLocale } from '../../src/render/types.js';
import { milano } from '../modules/helpers.js';
import { catalog } from './helpers.js';

const it_: ReportLocale = { language: 'it', numberLocale: 'it-IT', texts: 'it' };
const en: ReportLocale = { language: 'en', numberLocale: 'en-US', texts: 'en' };

describe('fixed module labels in the report language (008 review)', () => {
    it('keeps the English table equal to the module labels', () => {
        expect(FIXED_LABELS.en).toEqual({
            ...GAP_LABELS,
            ...ZONE_REASONS,
            ...HOUR_REASONS,
            other: 'Other categories',
            ...GROUP_LABELS,
            ...FIELD_LABELS,
        });
        expect(Object.keys(FIXED_LABELS.it).sort()).toEqual(Object.keys(FIXED_LABELS.en).sort());
    });

    it('translates reasons, gaps and aggregate rows by code, and rebuilds bands and days', () => {
        // band = dayFrom·1e6 + dayTo·1e4 + fromHour·100 + toHour: Mon-Sat 20-24
        const band = 0 * 1_000_000 + 5 * 10_000 + 20 * 100 + 24;
        const value = [{ band, label: 'Mon-Sat 20-24', reasons: [{ code: 'dayDrop', label: 'x' }] }];
        expect(localizeLabels('hours.bands', value, it_)).toEqual([
            { band, label: 'lun–sab 20–24', reasons: [{ code: 'dayDrop', label: FIXED_LABELS.it.dayDrop }] },
        ]);
        expect(localizeLabels('leads.byGap', [{ key: 'noWebsite', label: 'No website', count: 3 }], it_)).toEqual([
            { key: 'noWebsite', label: 'Senza sito web', count: 3 },
        ]);
        expect(localizeLabels('hours.byDay', [{ key: '6', label: 'Sunday', count: 1 }], it_)).toEqual([
            { key: '6', label: 'domenica', count: 1 },
        ]);
        expect(localizeLabels('hours.byDay', [{ key: '6', label: 'Sunday', count: 1 }], en)).toEqual([
            { key: '6', label: 'Sunday', count: 1 },
        ]);
    });

    it('never touches scraped labels, even when they look like a code', () => {
        const scraped = [{ key: 'noWebsite', label: { untrusted: 'noWebsite' }, count: 1, code: 'dayDrop' }];
        expect(localizeLabels('leads.byCategory', scraped, it_)).toEqual(scraped);
    });

    it('embeds Italian gap labels for an Italian report, English in summary data', () => {
        const mi = milano();
        const store = createResultStore();
        catalog.run({ module: 'leads' }, mi.places, mi.quality, store);
        const byGap = collectData(['leads.byGap'], store, { locale: it_, moduleOf: () => 'leads' })['leads.byGap'] as {
            label: string;
        }[];
        expect(byGap.map((r) => r.label)).toContain('Senza sito web');
        expect((store.get('leads.byGap') as { label: string }[]).map((r) => r.label)).toContain('No website');
    });
});

describe('module notes in the report language (008 review)', () => {
    it('translates every note code of every module into Italian, with numbers in the locale', async () => {
        const { MODULE_NOTE_TEXTS, localizeNotes } = await import('../../src/render/module-notes.js');
        const { LEADS_NOTE_CODES } = await import('../../src/modules/leads/schema.js');
        const { DENSITY_NOTE_CODES } = await import('../../src/modules/density/schema.js');
        const { HOURS_NOTE_CODES } = await import('../../src/modules/hours/schema.js');
        const it = MODULE_NOTE_TEXTS.it!;
        expect(Object.keys(it.leads).sort()).toEqual([...LEADS_NOTE_CODES].sort());
        expect(Object.keys(it.density).sort()).toEqual([...DENSITY_NOTE_CODES].sort());
        expect(Object.keys(it.hours).sort()).toEqual([...HOURS_NOTE_CODES].sort());
        const { EXPLORE_NOTE_CODES } = await import('../../src/modules/explore/schema.js');
        expect(Object.keys(it.explore).sort()).toEqual([...EXPLORE_NOTE_CODES].sort());
        const notes = [
            { code: 'hours-missing', message: '1234 places have no opening hours…', values: { count: 1234 } },
            { code: 'unknown', message: 'kept' },
        ];
        expect(localizeNotes('hours', notes, it_)).toEqual([
            { ...notes[0], message: it.hours['hours-missing'].replace('{count}', '1.234') },
            notes[1],
        ]);
        expect(localizeNotes('hours', notes, en)).toEqual(notes);
        const gap = [{ code: 'gap-not-evaluable', message: 'x', values: { gap: 'noWebsite', field: 'website' } }];
        expect((localizeNotes('leads', gap, it_) as { message: string }[])[0]!.message).toContain('"Senza sito web"');
    });

    it('leaves no placeholder unfilled for the notes the modules write', () => {
        const mi = milano();
        const store = createResultStore();
        catalog.run({ module: 'hours', params: {} }, mi.places, mi.quality, store);
        const data = collectData(['hours.notes'], store, { locale: it_, moduleOf: () => 'hours' });
        const messages = (data['hours.notes'] as { message: string }[]).map((n) => n.message);
        expect(messages.length).toBeGreaterThan(0);
        for (const m of messages) expect(m).not.toMatch(/\{\w+\}|places|hours/);
    });
});

describe('explore labels and notes in the report language (spec 009, FR-013a)', () => {
    it('translates fixed group labels with the decimal comma, keeps scraped group labels', () => {
        const mi = milano();
        const store = createResultStore();
        catalog.run({ module: 'explore', params: { groupBy: 'ratingBand' } }, mi.places, mi.quality, store);
        catalog.run(
            { module: 'explore', params: { groupBy: 'postalCode' }, as: 'byCap' },
            mi.places,
            mi.quality,
            store,
        );
        const data = collectData(['explore.groups', 'explore.byGroup', 'byCap.groups'], store, {
            locale: it_,
            moduleOf: () => 'explore',
        });
        const labels = (key: string) => (data[key] as { label: unknown }[]).map((r) => r.label);
        expect(labels('explore.groups')).toEqual(expect.arrayContaining(['4,5–5', '4–4,4']));
        expect(labels('explore.byGroup')).toEqual(expect.arrayContaining(['4,5–5']));
        expect(labels('byCap.groups')).toContain('20124');
        const en_ = collectData(['explore.groups'], store, { locale: en, moduleOf: () => 'explore' });
        expect((en_['explore.groups'] as { label: string }[]).map((r) => r.label)).toContain('4.5–5');
        expect(
            localizeLabels('x.groups', [{ key: 'notGiven', code: 'notGiven', label: 'Not given', count: 2 }], it_),
        ).toEqual([{ key: 'notGiven', code: 'notGiven', label: 'Non indicato', count: 2 }]);
    });

    it('writes explore notes in Italian with field names and numbers filled', () => {
        const mi = milano();
        const store = createResultStore();
        catalog.run(
            { module: 'explore', params: { groupBy: 'neighborhood', rating: { atLeast: 1 }, minGroupSize: 1 } },
            mi.places,
            mi.quality,
            store,
        );
        const data = collectData(['explore.notes'], store, { locale: it_, moduleOf: () => 'explore' });
        const messages = (data['explore.notes'] as { message: string }[]).map((n) => n.message);
        expect(messages.join(' ')).toContain('quartiere');
        for (const m of messages) expect(m).not.toMatch(/\{\w+\}|places|field\./);
    });
});

describe('coded values shown as text (008 review)', () => {
    it('translates the leads contact channel', () => {
        expect(localizeLabels('leads.all', [{ contact: 'none' }, { contact: 'phone' }], it_)).toEqual([
            { contact: 'Nessuno' },
            { contact: 'Telefono' },
        ]);
    });
});
