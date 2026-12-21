import { describe, expect, it } from 'vitest';
import { newYork, milano } from '../modules/helpers.js';
import { composeWith, metaFor, recordingLogger, render, RICH_LAYOUT_IT, SIMPLE_LAYOUT_EN, catalog } from './helpers.js';
import { renderReport } from '../../src/render/index.js';
import * as program from '../../src/render/program.js';
import { vi } from 'vitest';
import type { Composition } from '../../src/compose/types.js';

const mi = milano();
const ny = newYork();

const config = (html: string) =>
    JSON.parse(/<script type="application\/json" id="report-config">(.*?)<\/script>/s.exec(html)![1]!);
const programOf = (html: string) =>
    JSON.parse(/<script type="application\/json" id="report-program">(.*?)<\/script>/s.exec(html)![1]!) as string;

describe('renderReport (contracts/render.md)', () => {
    it('renders the Milan LLM layout in Italian', async () => {
        const composition = await composeWith(mi, { layout: RICH_LAYOUT_IT, question: 'chi contattare' });
        const report = await render(composition, metaFor(mi));
        expect(report.layoutOrigin).toBe('llm');
        expect(report.locale).toEqual({ language: 'it', numberLocale: 'it-IT', texts: 'it' });
        expect(report.bytes).toBe(Buffer.byteLength(report.html));
        const cfg = config(report.html);
        expect(cfg.header.places).toBe('100 attività analizzate');
        expect(cfg.header.generated).toBe('Generato il 15 dicembre 2026');
        expect(cfg.texts['table.next']).toBe('Successiva');
        expect(programOf(report.html)).not.toContain('{{');
    });

    it('renders New York without question in English, LLM layout and fallback', async () => {
        const llm = await render(await composeWith(ny, { layout: SIMPLE_LAYOUT_EN }), metaFor(ny, 'New York'));
        expect(llm.layoutOrigin).toBe('llm');
        expect(llm.locale.texts).toBe('en');
        const fallback = await render(await composeWith(ny), metaFor(ny, 'New York'));
        expect(fallback.layoutOrigin).toBe('fallback');
        expect(config(fallback.html).notes.map((n: { code: string }) => n.code)).toContain('llm-unavailable');
    });

    it('renders header and notes only when no analysis ran', async () => {
        const composition = await composeWith(mi);
        const empty: Composition = {
            ...composition,
            layout: undefined,
            runs: [],
            origin: { selection: 'none', layout: 'none' },
            notes: [{ code: 'no-module-available', message: 'No analysis can run on this dataset.' }],
        };
        const report = await render(empty, metaFor(mi));
        expect(programOf(report.html)).toBe('');
        expect(config(report.html).notes[0].message).toBe('No analysis can run on this dataset.');
    });

    it('names a skipped analysis with its title in the report language (spec 011)', async () => {
        const { note } = await import('../../src/compose/notes.js');
        const skipped = { ...note('run-params-invalid', 'Explore: filter, group, sort'), module: 'explore' as const };
        const it = await composeWith(mi, { layout: RICH_LAYOUT_IT, question: 'chi contattare' });
        const itNotes = config((await render({ ...it, notes: [skipped] }, metaFor(mi))).html).notes;
        expect(itNotes[0].message).toBe(
            'Questa analisi richiesta non si è potuta impostare e non viene mostrata: Esplora i dati',
        );
        expect(itNotes[0].message).not.toContain('Explore');
        const en = await composeWith(ny, { layout: SIMPLE_LAYOUT_EN });
        const enNotes = config((await render({ ...en, notes: [skipped] }, metaFor(ny, 'New York'))).html).notes;
        expect(enNotes[0].message).toBe(
            'This requested analysis could not be set up and is not shown: Explore: filter, group, sort',
        );
    });

    it('falls back to the standard layout when the custom one cannot be rendered (FR-009)', async () => {
        const composition = await composeWith(mi, { layout: RICH_LAYOUT_IT, question: 'chi contattare' });
        const spy = vi.spyOn(program, 'prepareProgram');
        const real = spy.getMockImplementation() ?? (program.prepareProgram as typeof program.prepareProgram);
        void real;
        spy.mockImplementationOnce(() => {
            throw new Error('boom');
        });
        const { logger, warnings } = recordingLogger();
        const report = await renderReport(composition, metaFor(mi), { catalog, logger });
        spy.mockRestore();
        expect(report.layoutOrigin).toBe('render-fallback');
        expect(report.notes.map((n) => n.code)).toContain('render-fallback');
        expect(config(report.html).notes.some((n: { message: string }) => n.message.includes('standard'))).toBe(true);
        expect(warnings[0]).toMatch(/custom layout failed/);
    });

    it('throws when the fallback fails too', async () => {
        const composition = await composeWith(mi, { layout: RICH_LAYOUT_IT, question: 'chi contattare' });
        const spy = vi.spyOn(program, 'prepareProgram').mockImplementation(() => {
            throw new Error('boom');
        });
        await expect(render(composition, metaFor(mi))).rejects.toThrow('boom');
        spy.mockRestore();
    });

    it('is deterministic (research R12)', async () => {
        const composition = await composeWith(mi, { layout: RICH_LAYOUT_IT, question: 'chi contattare' });
        const a = await render(composition, metaFor(mi));
        const b = await render(composition, metaFor(mi));
        expect(a.html).toBe(b.html);
    });
});

describe('renderReport with the map background (US5)', () => {
    it('embeds the drawn street map and logs it', async () => {
        const { fakeMapDeps } = await import('./map/fakes.js');
        const composition = await composeWith(mi, { layout: RICH_LAYOUT_IT, question: 'chi contattare' });
        const rec = recordingLogger();
        const map = fakeMapDeps();
        const report = await render(composition, metaFor(mi), { map, logger: rec.logger });
        expect(report.basemap).toEqual({ kind: 'tiles' });
        const cfg = config(report.html);
        expect(cfg.basemap.kind).toBe('tiles');
        expect(cfg.basemap.image).toMatch(/^data:image\/svg\+xml;base64,/);
        expect(report.notes.map((n) => n.code)).not.toContain('map-basemap-unavailable');
        expect(rec.infos).toContain('Map background prepared');
    });

    it('OpenFreeMap not answering: neutral background and a note for the reader, same report otherwise', async () => {
        const { fakeMapDeps } = await import('./map/fakes.js');
        const composition = await composeWith(mi, { layout: RICH_LAYOUT_IT, question: 'chi contattare' });
        const map = fakeMapDeps({ fetch: () => Promise.reject(new Error('request failed')) });
        const report = await render(composition, metaFor(mi), { map });
        expect(report.basemap).toEqual({ kind: 'neutral', reason: 'provider-error' });
        expect(report.notes.map((n) => n.code)).toContain('map-basemap-unavailable');
        expect(report.layoutOrigin).toBe(composition.origin.layout);
    });

    it('switch off: neutral background without a note', async () => {
        const composition = await composeWith(mi, { layout: RICH_LAYOUT_IT, question: 'chi contattare' });
        const report = await render(composition, metaFor(mi));
        expect(report.basemap).toEqual({ kind: 'neutral', reason: 'disabled' });
        expect(report.notes.map((n) => n.code)).not.toContain('map-basemap-unavailable');
    });
});
