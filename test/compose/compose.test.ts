import { describe, expect, it } from 'vitest';
import { errorPlace } from '../../src/compose/compose.js';
import { validateLayout } from '../../src/compose/index.js';
import { selection, type Scripted } from './fake-llm.js';
import { composeWith, english, gymshark } from './helpers.js';
import { BAD_LAYOUT, EXPLORE_GROUPS_LAYOUT, GOOD_LAYOUT, GOOD_LAYOUT_EN } from './layouts.js';

const QUESTION = 'annunci di Gymshark attivi da oltre 30 giorni';

describe('compose', () => {
    it('question → select → layout accepted', async () => {
        const { composition, llm } = await composeWith([gymshark, GOOD_LAYOUT], QUESTION);
        expect(llm.steps()).toEqual(['select', 'params', 'layout']);
        expect(composition.origin).toEqual({ selection: 'llm', layout: 'llm' });
        expect(composition.language).toBe('it');
        expect(composition.layout).toEqual({
            program: GOOD_LAYOUT,
            dataKeys: ['longevity.ads'],
            placeholders: ['longevity.metrics.activeAds'],
        });
        expect(composition.notes).toEqual([]);
    });

    it('sends the layout context: language, runs, data keys, placeholders and components', async () => {
        const { llm } = await composeWith([gymshark, GOOD_LAYOUT], QUESTION);
        const request = llm.requests[2]!;
        expect(request.jsonSchema).toBeUndefined();
        const [system, context, question] = request.messages;
        expect(system?.content).toContain('get_report_data');
        expect(system?.content).toContain('TextContent(');
        const payload = JSON.parse(context!.content.slice(context!.content.indexOf('{')));
        expect(payload.language).toBe('it');
        expect(payload.runs[0]).toMatchObject({ runId: 'longevity', module: 'longevity' });
        expect(payload.runs[0].package.selection.length).toBeGreaterThan(0);
        expect(payload.dataKeys).toContainEqual(
            expect.objectContaining({
                key: 'longevity.ads',
                type: 'table',
                columns: expect.arrayContaining(['daysRunning']),
            }),
        );
        for (const key of ['longevity.metrics.activeAds', 'longevity.params.minDays'])
            expect(payload.placeholders).toContainEqual(expect.objectContaining({ key }));
        expect(question?.content).toContain(`<user_question>"${QUESTION}"</user_question>`);
    });

    it('corrects the layout once, sending back the answer and the errors', async () => {
        const { composition, llm } = await composeWith([gymshark, BAD_LAYOUT, GOOD_LAYOUT], QUESTION);
        expect(composition.origin.layout).toBe('llm-corrected');
        const second = llm.requests[3]!.messages;
        expect(second.at(-2)).toEqual({ role: 'assistant', content: BAD_LAYOUT });
        expect(second.at(-1)?.content).toContain('digits');
    });

    it('falls back to the code layout, in the report language, after two wrong layouts', async () => {
        const { composition } = await composeWith([gymshark, BAD_LAYOUT, BAD_LAYOUT], QUESTION);
        expect(composition.origin).toEqual({ selection: 'llm', layout: 'fallback' });
        expect(composition.notes.map((n) => n.code)).toEqual(['layout-fallback']);
        expect(composition.layout?.program).toContain('Annunci in corso');
        expect(composition.layout?.program).not.toContain('Running ads');
    });

    it.each([
        ['accepted', [gymshark, GOOD_LAYOUT]],
        ['corrected', [gymshark, BAD_LAYOUT, GOOD_LAYOUT]],
        ['fallback', [gymshark, BAD_LAYOUT, BAD_LAYOUT]],
        ['llm error', [gymshark, { error: 'http' }]],
    ] as [string, Scripted[]][])('returns a layout valid on its store (%s)', async (_name, script) => {
        const { composition } = await composeWith(script, QUESTION);
        expect(validateLayout(composition.layout!.program, composition.store)).toEqual({
            ok: true,
            ...composition.layout,
        });
    });

    it('is deterministic with the same answers', async () => {
        const once = async () => {
            const { composition: c } = await composeWith([gymshark, BAD_LAYOUT, GOOD_LAYOUT], QUESTION);
            return {
                ...c,
                store: c.store.keys().map((k) => [k, c.store.get(k)]),
                usage: { ...c.usage, calls: c.usage.calls.map((x) => ({ ...x, durationMs: 0 })) },
            };
        };
        expect(await once()).toEqual(await once());
    });

    it('the report language comes from the input, not from the question', async () => {
        const { composition, llm } = await composeWith([gymshark, GOOD_LAYOUT_EN], QUESTION, english);
        expect(composition.language).toBe('en');
        expect(composition.origin.layout).toBe('llm');
        const context = llm.requests.find((r) => r.step === 'layout')!.messages[1]!.content;
        expect(context).toContain('"language":"en"');
    });

    it('a subtitle in another language than the report never reaches the page', async () => {
        const layout = GOOD_LAYOUT.replace(
            'CardHeader("Annunci che durano di più")',
            'CardHeader("Annunci che durano di più", "Longest running ads")',
        );
        const { composition } = await composeWith([gymshark, layout], QUESTION);
        expect(composition.origin.layout).toBe('llm-repaired');
        expect(composition.layout?.program).not.toContain('Longest running');
        expect(composition.layoutRepairs?.kinds).toEqual(['text-dropped']);
    });

    it('composes a grouped explore run', async () => {
        const { composition } = await composeWith(
            [
                selection([{ module: 'explore', params: { formats: ['video'], groupBy: 'offer' } }]),
                EXPLORE_GROUPS_LAYOUT,
            ],
            'Which offers do video ads use?',
            english,
        );
        expect(composition.origin).toEqual({ selection: 'llm', layout: 'llm' });
        expect(composition.layout?.dataKeys).toEqual(['explore.groups']);
    });
});

describe('log lines of refused answers', () => {
    it('errorPlace keeps the component and prop of the message, never the text', () => {
        expect(
            errorPlace({ code: 'digits-in-text', message: 'TextContent.text contains digits: write every number…' }),
        ).toBe('digits-in-text@TextContent.text');
        expect(
            errorPlace({ code: 'parse-error', message: 'CardHeader takes 2 arg(s), got 9 (7 excess dropped)' }),
        ).toBe('parse-error@CardHeader');
        expect(errorPlace({ code: 'missing-root', message: 'The program has no root.' })).toBeUndefined();
        expect(errorPlace({ code: 'parse-error', message: 'Unexpected "Le 5 offerte"' })).toBeUndefined();
    });

    it('a refused choice is logged with codes and our messages, never names', async () => {
        const refused = selection([{ module: 'explore', params: { advertisers: ['Nonexistent <b>'] } }]);
        const fixed = selection([{ module: 'explore', params: { formats: ['video'], groupBy: 'offer' } }]);
        const { lines } = await composeWith([refused, fixed, EXPLORE_GROUPS_LAYOUT], 'video ads', english);
        const line = lines.find((l) => l.message === 'Selection rejected');
        expect(line?.data).toMatchObject({ attempt: 1, errors: expect.arrayContaining(['advertiser-not-found']) });
        expect(JSON.stringify(line?.data)).not.toContain('Nonexistent');
    });
});
