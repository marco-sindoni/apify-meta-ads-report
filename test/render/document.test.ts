import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { assembleDocument, contentSecurityPolicy, loadAppCode } from '../../src/render/document.js';

const app = { js: 'console.log("app")', css: 'body{color:red}' };

describe('assembleDocument (contracts/render.md, research R5)', () => {
    const html = assembleDocument({
        language: 'it',
        title: 'Report <x> & "y"',
        noscript: 'Serve JavaScript',
        config: { a: '</script>' },
        program: 'root = Stack([])',
        data: { k: [{ name: '<img onerror=1>' }] },
        app,
    });

    it('is a complete document with language and viewport', () => {
        expect(html.startsWith('<!DOCTYPE html>\n<html lang="it">')).toBe(true);
        expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1">');
        expect(html).toContain('<noscript>Serve JavaScript</noscript>');
        expect(html).toContain('<title>Report &lt;x&gt; &amp; &quot;y&quot;</title>');
    });

    it('declares the CSP with the hash of the inline script', () => {
        const hash = createHash('sha256').update(app.js).digest('base64');
        expect(html).toContain(`content="${contentSecurityPolicy(hash)}"`);
        expect(contentSecurityPolicy(hash)).toBe(
            `default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; img-src data:; font-src 'none'; connect-src 'none'; form-action 'none'; base-uri 'none'`,
        );
    });

    it('has the three JSON blocks, safely encoded', () => {
        for (const id of ['report-config', 'report-program', 'report-data']) {
            expect(html).toContain(`<script type="application/json" id="${id}">`);
        }
        expect(html.match(/<\/script>/g)).toHaveLength(4);
        expect(html).not.toContain('<img');
    });

    it('is deterministic (research R12)', () => {
        const again = assembleDocument({
            language: 'it',
            title: 'Report <x> & "y"',
            noscript: 'Serve JavaScript',
            config: { a: '</script>' },
            program: 'root = Stack([])',
            data: { k: [{ name: '<img onerror=1>' }] },
            app,
        });
        expect(again).toBe(html);
    });

    it('refuses page code that would close the script block', () => {
        expect(() =>
            assembleDocument({
                language: 'en',
                title: 't',
                noscript: 'n',
                config: {},
                program: '',
                data: {},
                app: { js: 'x="</script>"', css: '' },
            }),
        ).toThrow(/script/);
    });

    it('finds the built page code under dist/', () => {
        const code = loadAppCode();
        expect(code.js.length).toBeGreaterThan(100_000);
        expect(code.css).toContain('.r-card');
    });
});
