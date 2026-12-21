import { describe, expect, it } from 'vitest';
import { stripPlaceholders } from '../../src/compose/layout/placeholders.js';
import { milano, newYork } from '../modules/helpers.js';
import { NUMBER_FORMATS } from '../../src/modules/types.js';
import { composeWith, metaFor, render, RICH_LAYOUT_IT, SIMPLE_LAYOUT_EN } from './helpers.js';

const DIGIT = /\p{Nd}/u;
const programOf = (html: string) =>
    JSON.parse(/<script type="application\/json" id="report-program">(.*?)<\/script>/s.exec(html)![1]!) as string;

/** String literals of a program, in order. */
const literals = (program: string) => [...program.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]!);

describe('every number in generated text comes from a placeholder (SC-003)', () => {
    const cases = [
        { name: 'Milan LLM', data: milano(), layout: RICH_LAYOUT_IT, question: 'lead' },
        { name: 'New York LLM', data: newYork(), layout: SIMPLE_LAYOUT_EN },
        { name: 'New York fallback', data: newYork() },
    ];
    for (const c of cases) {
        it(c.name, async () => {
            const composition = await composeWith(c.data, {
                ...(c.layout ? { layout: c.layout } : {}),
                ...(c.question ? { question: c.question } : {}),
            });
            const original = composition.layout!.program;
            const rendered = programOf((await render(composition, metaFor(c.data))).html);
            // Empty literals carry no text (the ZoneMap caption slot added by the renderer, spec 007).
            const keep = (l: string) => l !== '' && !['number', ...NUMBER_FORMATS].includes(l);
            const before = literals(original).filter(keep);
            const after = literals(rendered).filter(keep);
            expect(after).toHaveLength(before.length);
            before.forEach((text, i) => {
                // Outside placeholders the composer text has no digits; every digit after rendering
                // is where a placeholder was.
                expect(DIGIT.test(stripPlaceholders(text)), text).toBe(false);
                const parts = text.split(/\{\{[^{}]+\}\}/);
                let rest = after[i]!;
                for (const part of parts) {
                    const at = rest.indexOf(part);
                    expect(at, `${text} → ${after[i]}`).toBeGreaterThanOrEqual(0);
                    // between two literal parts only a formatted number (or the dash for a missing value)
                    expect(rest.slice(0, at), after[i]).toMatch(/^[\d.,\s%\u2014\u202f\u00a0-]*$/);
                    rest = rest.slice(at + part.length);
                }
            });
        });
    }
});
