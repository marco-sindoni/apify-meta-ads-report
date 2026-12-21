/** Assembly of the self-contained report document (contracts/render.md, research R5, R10). */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeJsonForScript } from './embed.js';
import type { EmbeddedData } from './types.js';

export interface AppCode {
    js: string;
    css: string;
}

let cached: AppCode | undefined;

/** Finds dist/report-app.{js,css} from src/render (tsx, tests) or dist/render (built actor). */
export function loadAppCode(): AppCode {
    if (cached) return cached;
    let dir = dirname(fileURLToPath(import.meta.url));
    for (let i = 0; i < 5; i++) {
        const js = join(dir, 'dist', 'report-app.js');
        const flat = join(dir, 'report-app.js');
        const found = existsSync(js) ? js : existsSync(flat) && dir.endsWith('dist') ? flat : undefined;
        if (found) {
            const css = found.replace(/\.js$/, '.css');
            cached = { js: readFileSync(found, 'utf8'), css: existsSync(css) ? readFileSync(css, 'utf8') : '' };
            return cached;
        }
        dir = dirname(dir);
    }
    throw new Error('Report page code not found: run "npm run build:app" (dist/report-app.js).');
}

/** For tests that rebuild the bundle. */
export function resetAppCodeCache(): void {
    cached = undefined;
}

const escapeHtml = (text: string) =>
    text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The inline script must not contain "</script": the bundle is checked, never altered. */
function scriptSafe(js: string): string {
    if (/<\/script/i.test(js)) throw new Error('The report page code contains "</script"');
    return js;
}

export function contentSecurityPolicy(scriptHash: string): string {
    return [
        "default-src 'none'",
        `script-src 'sha256-${scriptHash}'`,
        "style-src 'unsafe-inline'",
        'img-src data:',
        "font-src 'none'",
        "connect-src 'none'",
        "form-action 'none'",
        "base-uri 'none'",
    ].join('; ');
}

export interface DocumentParts {
    language: string;
    title: string;
    noscript: string;
    config: unknown;
    program: string;
    data: EmbeddedData;
    app?: AppCode;
}

export function assembleDocument(parts: DocumentParts): string {
    const app = parts.app ?? loadAppCode();
    const js = scriptSafe(app.js);
    const hash = createHash('sha256').update(js, 'utf8').digest('base64');
    if (/<\/style/i.test(app.css)) throw new Error('The report page style contains "</style"');
    return [
        '<!DOCTYPE html>',
        `<html lang="${escapeHtml(parts.language)}">`,
        '<head>',
        '<meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        `<meta http-equiv="Content-Security-Policy" content="${contentSecurityPolicy(hash)}">`,
        '<meta name="referrer" content="no-referrer">',
        `<title>${escapeHtml(parts.title)}</title>`,
        `<style>${app.css}</style>`,
        '</head>',
        '<body>',
        `<noscript>${escapeHtml(parts.noscript)}</noscript>`,
        '<div id="report"></div>',
        `<script type="application/json" id="report-config">${encodeJsonForScript(parts.config)}</script>`,
        `<script type="application/json" id="report-program">${encodeJsonForScript(parts.program)}</script>`,
        `<script type="application/json" id="report-data">${encodeJsonForScript(parts.data)}</script>`,
        `<script>${js}</script>`,
        '</body>',
        '</html>',
        '',
    ].join('\n');
}
