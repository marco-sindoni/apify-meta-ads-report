/**
 * Preview pages of the report in out/, from the real fixtures with the LLM simulated: no network, no cost.
 *
 *   npx tsx scripts/render-preview.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Composition } from '../src/compose/types.js';
import type { AcceptedResult } from '../src/data/types.js';
import { curious, official } from '../test/modules/helpers.js';
import { composeWith, metaFor, render, RICH_LAYOUT_IT, SIMPLE_LAYOUT_EN } from '../test/render/helpers.js';
import { HOSTILE_LAYOUT, hostileData } from '../test/render/hostile.js';

process.env.DO_NOT_TRACK = '1';
process.env.OPENUI_TELEMETRY_DISABLED = '1';

const out = fileURLToPath(new URL('../out/', import.meta.url));
mkdirSync(out, { recursive: true });

const it = curious('it');
const en = curious('en');
const hostile = hostileData();
const oneRun = (module: string, params: object = {}) => ({ question: 'x', runs: [{ module, params }] });

const previews: [string, AcceptedResult, Composition][] = [
    ['preview-standard-en.html', en, await composeWith(en)],
    ['preview-standard-it.html', it, await composeWith(it)],
    ['preview-official-en.html', official(), await composeWith(official())],
    ['preview-messaging-it.html', it, await composeWith(it, { layout: RICH_LAYOUT_IT, ...oneRun('messaging') })],
    ['preview-longevity-en.html', en, await composeWith(en, { layout: SIMPLE_LAYOUT_EN, ...oneRun('longevity') })],
    [
        'preview-explore-it.html',
        it,
        await composeWith(it, oneRun('explore', { formats: ['video'], groupBy: 'offer', startedFrom: '2026-06-01' })),
    ],
    ['preview-hostile.html', hostile, await composeWith(hostile, { layout: HOSTILE_LAYOUT, ...oneRun('longevity') })],
];

for (const [name, data, composition] of previews) {
    const report = render(composition, metaFor(data));
    writeFileSync(`${out}${name}`, report.html);
    console.log(
        `out/${name}: ${(report.bytes / 1024).toFixed(0)} KB, layout ${report.layoutOrigin}, language ${report.locale.language}`,
    );
}
