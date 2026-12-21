import { afterEach, describe, expect, it, vi } from 'vitest';
import { note } from '../../src/compose/notes.js';
import type { Composition } from '../../src/compose/types.js';
import * as program from '../../src/render/program.js';
import { curious } from '../modules/helpers.js';
import { composeWith, metaFor, recordingLogger, render, RICH_LAYOUT_IT, SIMPLE_LAYOUT_EN } from './helpers.js';

const it_ = curious('it');
const en = curious('en');

const block = (html: string, id: string) =>
    JSON.parse(new RegExp(`<script type="application/json" id="${id}">(.*?)</script>`, 's').exec(html)![1]!);
const config = (html: string) => block(html, 'report-config');
const italian = () =>
    composeWith(it_, { layout: RICH_LAYOUT_IT, question: 'offerte', runs: [{ module: 'messaging' }] });

afterEach(() => vi.restoreAllMocks());

describe('renderReport (contracts/render.md)', () => {
    it('renders the LLM layout in Italian', async () => {
        const report = render(await italian(), metaFor(it_));
        expect(report.layoutOrigin).toBe('llm');
        expect(report.locale).toEqual({ language: 'it', numberLocale: 'it-IT', texts: 'it' });
        expect(report.bytes).toBe(Buffer.byteLength(report.html));
        const cfg = config(report.html);
        expect(cfg.header.ads).toBe('120 annunci analizzati');
        expect(cfg.header.source).toMatch(/^Parola chiave: materassi \(Italia\)$/);
        expect(cfg.header.generated).toBe('Generato il 21 dicembre 2026');
        expect(cfg.texts['table.next']).toBe('Successiva');
        expect(block(report.html, 'report-program')).not.toContain('{{');
    });

    it('renders in English without a question: LLM layout and standard layout', async () => {
        const llm = render(await composeWith(en, { layout: SIMPLE_LAYOUT_EN }), metaFor(en));
        expect(llm.layoutOrigin).toBe('llm');
        expect(llm.locale.texts).toBe('en');
        const standard = render(await composeWith(en), metaFor(en));
        expect(standard.layoutOrigin).toBe('fallback');
        expect(config(standard.html).notes.map((n: { code: string }) => n.code)).toContain('llm-unavailable');
    });

    it('renders header and notes only when no analysis ran', async () => {
        const empty: Composition = {
            ...(await composeWith(it_)),
            layout: undefined,
            runs: [],
            origin: { selection: 'none', layout: 'none' },
            notes: [{ code: 'no-module-available', message: 'No analysis can run on this dataset.' }],
        };
        const report = render(empty, metaFor(it_));
        expect(block(report.html, 'report-program')).toBe('');
        expect(config(report.html).notes[0].message).toBe('Su questo dataset non si può eseguire nessuna analisi.');
    });

    it('names a skipped analysis with its title in the report language', async () => {
        const skipped = { ...note('run-params-invalid', 'Longest-running ads'), module: 'longevity' as const };
        const message = (html: string) => config(html).notes[0].message as string;
        const inItalian = message(render({ ...(await italian()), notes: [skipped] }, metaFor(it_)).html);
        expect(inItalian).toMatch(/^Questa analisi richiesta non si è potuta impostare/);
        expect(inItalian).not.toContain('Longest-running');
        const english = await composeWith(en, { layout: SIMPLE_LAYOUT_EN });
        expect(message(render({ ...english, notes: [skipped] }, metaFor(en)).html)).toBe(
            'This requested analysis could not be set up and is not shown: Longest-running ads',
        );
    });

    it('falls back to the standard layout when the custom one cannot be rendered', async () => {
        const composition = await italian();
        vi.spyOn(program, 'prepareProgram').mockImplementationOnce(() => {
            throw new Error('boom');
        });
        const { logger, warnings } = recordingLogger();
        const report = render(composition, metaFor(it_), { logger });
        expect(report.layoutOrigin).toBe('render-fallback');
        expect(report.notes.map((n) => n.code)).toContain('render-fallback');
        expect(warnings[0]).toMatch(/custom layout failed/);
    });

    it('throws when the standard layout fails too', async () => {
        const composition = await italian();
        vi.spyOn(program, 'prepareProgram').mockImplementation(() => {
            throw new Error('boom');
        });
        expect(() => render(composition, metaFor(it_))).toThrow('boom');
    });

    it('is deterministic', async () => {
        const composition = await italian();
        expect(render(composition, metaFor(it_)).html).toBe(render(composition, metaFor(it_)).html);
    });
});
