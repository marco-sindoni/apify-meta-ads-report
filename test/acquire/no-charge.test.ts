import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createFakeGateway } from './fake-gateway.js';

const ACQUIRE_DIR = new URL('../../src/acquire/', import.meta.url);

describe('acquisition never charges (FR-014)', () => {
    it('has no charging call anywhere in src/acquire', () => {
        const files = readdirSync(ACQUIRE_DIR).filter((f) => f.endsWith('.ts'));
        expect(files.length).toBeGreaterThan(5);
        for (const file of files) {
            const source = readFileSync(new URL(file, ACQUIRE_DIR), 'utf8');
            expect(source, file).not.toMatch(/\.charge\s*\(|ChargingManager|getChargingManager|pay-per-event/i);
        }
    });

    it('exposes a gateway without any charging method', () => {
        const methods = Object.keys(createFakeGateway()).filter((k) => k !== 'calls');
        expect(methods.sort()).toEqual([
            'getDataset',
            'getScraperListing',
            'listItems',
            'runScraper',
            'secondsLeft',
            'userIsPaying',
        ]);
    });
});
