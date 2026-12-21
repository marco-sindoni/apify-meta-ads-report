/**
 * Builds the code of the report page (research R10): React, the OpenUI renderer and our component library,
 * bundled by esbuild into dist/report-app.js and dist/report-app.css. Run once at build time, not per run.
 *
 *   npx tsx scripts/build-report-app.ts
 */
import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

process.env.DO_NOT_TRACK = '1';
process.env.OPENUI_TELEMETRY_DISABLED = '1';

const root = fileURLToPath(new URL('..', import.meta.url));

export async function buildReportApp(outdir = `${root}dist`): Promise<void> {
    mkdirSync(outdir, { recursive: true });
    await build({
        absWorkingDir: root,
        entryPoints: { 'report-app': 'src/render/browser/main.tsx' },
        outdir,
        bundle: true,
        minify: true,
        format: 'iife',
        target: 'es2020',
        platform: 'browser',
        jsx: 'automatic',
        legalComments: 'none',
        define: {
            'process.env.NODE_ENV': '"production"',
            'process.env.DO_NOT_TRACK': '"1"',
            'process.env.OPENUI_TELEMETRY_DISABLED': '"1"',
        },
        tsconfig: 'src/render/browser/tsconfig.json',
        logLevel: 'error',
    });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
    await buildReportApp();
    console.log('Built dist/report-app.js and dist/report-app.css');
}
