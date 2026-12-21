import { describe, expect, it } from 'vitest';
import { cleanName, escapeXml, LabelPlacer, MAX_NAME_LENGTH } from '../../../src/render/map/labels.js';

const FRAME = { minX: 0, minY: 0, maxX: 1000, maxY: 1000 };

describe('labels (spec 014 FR-002, FR-010)', () => {
    it('two labels never overlap: the second one at the same spot is left out', () => {
        const placer = new LabelPlacer(FRAME, 1);
        expect(placer.point('Brera', { x: 500, y: 500 }, 12, 'p')).toBe(true);
        expect(placer.point('Garibaldi', { x: 505, y: 505 }, 12, 'p')).toBe(false);
        expect(placer.point('Isola', { x: 500, y: 600 }, 12, 'p')).toBe(true);
        expect(placer.svg().texts.match(/<text/g)).toHaveLength(2);
    });

    it('labels that would cross the frame edge are left out', () => {
        const placer = new LabelPlacer(FRAME, 1);
        expect(placer.point('Porta Venezia', { x: 5, y: 500 }, 12, 'p')).toBe(false);
    });

    it('the same name is written once in an area (tiles repeat features near their edges)', () => {
        const placer = new LabelPlacer(FRAME, 1);
        expect(placer.point('Milano', { x: 300, y: 300 }, 12, 'p')).toBe(true);
        expect(placer.point('Milano', { x: 350, y: 380 }, 12, 'p')).toBe(false);
    });

    it('road names follow the road left to right, never upside down', () => {
        const placer = new LabelPlacer(FRAME, 1);
        const right_to_left = [
            { x: 900, y: 500 },
            { x: 100, y: 520 },
        ];
        expect(placer.line('Via Torino', right_to_left, 10, 'r')).toBe(true);
        const { defs, texts } = placer.svg();
        const d = /d="M([\d.]+) [\d.]+l(-?[\d.]+)/.exec(defs)!;
        expect(Number(d[2])).toBeGreaterThan(0);
        expect(texts).toContain('<textPath href="#l0" startOffset="50%">Via Torino</textPath>');
    });

    it('no name on a stretch shorter than the name or with a sharp turn', () => {
        const placer = new LabelPlacer(FRAME, 1);
        expect(
            placer.line(
                'Via Alessandro Manzoni',
                [
                    { x: 100, y: 100 },
                    { x: 140, y: 100 },
                ],
                10,
                'r',
            ),
        ).toBe(false);
        const zigzag = Array.from({ length: 30 }, (_, i) => ({ x: 100 + i * 10, y: 300 + (i % 2) * 15 }));
        expect(placer.line('Via Zig', zigzag, 10, 'r')).toBe(false);
    });

    it('names are cleaned, cut and escaped', () => {
        expect(cleanName('  Via\u0000 \u202Eevil\u200B  Roma ')).toBe('Via evil Roma');
        expect(cleanName('')).toBeUndefined();
        expect(cleanName(42)).toBeUndefined();
        expect([...cleanName('é'.repeat(200))!]).toHaveLength(MAX_NAME_LENGTH);
        expect(escapeXml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&apos;&amp;&apos;&lt;/a&gt;');
    });
});
