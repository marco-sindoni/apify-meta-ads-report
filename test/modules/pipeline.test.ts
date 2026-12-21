import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createCatalog, leadsModule, runDefaultModules } from '../../src/modules/index.js';
import { newYork, qualityFor } from './helpers.js';

const MODULES_DIR = fileURLToPath(new URL('../../src/modules/', import.meta.url));

function tsFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((f) => {
        const path = join(dir, f);
        return statSync(path).isDirectory() ? tsFiles(path) : f.endsWith('.ts') ? [path] : [];
    });
}

describe('pipeline: validated data → default modules (FR-023)', () => {
    const ny = newYork();

    it('runs leads, density and hours with defaults on New York and summarizes them', () => {
        const { store, summary } = runDefaultModules(createCatalog(), ny.places, ny.quality);
        expect(summary.map((s) => s.module)).toEqual(['leads', 'density', 'hours']);
        expect(store.has('density.ranking') && store.has('hours.bands')).toBe(true);
        expect(summary[0]).toEqual(expect.objectContaining({ runId: 'leads', module: 'leads' }));
        expect(summary[0]?.metrics.leadCount).toBe(24);
        expect(store.has('leads.all')).toBe(true);
    });

    it('never runs a module with inDefaultReport false, such as explore (spec 009, FR-016)', () => {
        const catalog = createCatalog();
        expect(catalog.declaration('explore').inDefaultReport).toBe(false);
        expect(ny.quality.modules.explore?.available).toBe(true);
        const { summary } = runDefaultModules(catalog, ny.places, ny.quality);
        expect(summary.map((s) => s.module)).not.toContain('explore');
    });

    it('skips modules that spec 001 marked unavailable', () => {
        const { summary } = runDefaultModules(createCatalog(), ny.places, qualityFor(ny.quality.profile, false));
        expect(summary.map((s) => s.module)).toEqual(['density', 'hours']);
    });

    it('never charges: no charging call anywhere in src/modules', () => {
        const files = tsFiles(MODULES_DIR);
        expect(files.length).toBeGreaterThan(10);
        for (const file of files) {
            expect(readFileSync(file, 'utf8'), file).not.toMatch(
                /\.charge\s*\(|ChargingManager|getChargingManager|pay-per-event/i,
            );
        }
    });
});

describe('collection info for the modules (spec 007, research R9)', () => {
    const ny = newYork();
    const provenance = (mode: 'search' | 'dataset', rowsReceived: number) => ({
        mode,
        maxPlaces: 100,
        datasetId: 'd',
        rowsReceived,
        acquiredAt: '2026-12-18T00:00:00.000Z',
    });

    it('flags a search that returned at least maxPlaces rows, never a dataset', async () => {
        const { collectionInfo } = await import('../../src/pipeline.js');
        expect(collectionInfo(provenance('search', 100), ny.quality)).toEqual({
            truncatedByLimit: 0,
            searchLimitReached: true,
        });
        expect(collectionInfo(provenance('search', 99), ny.quality).searchLimitReached).toBe(false);
        expect(collectionInfo(provenance('dataset', 500), ny.quality).searchLimitReached).toBe(false);
    });

    it('carries the places cut by maxPlaces after validation', async () => {
        const { collectionInfo } = await import('../../src/pipeline.js');
        const quality = { ...ny.quality, truncatedByLimit: 7 };
        expect(collectionInfo(provenance('dataset', 107), quality).truncatedByLimit).toBe(7);
    });

    it('passes it to every module run', () => {
        const seen: unknown[] = [];
        const spy = {
            ...leadsModule,
            run: (...args: Parameters<typeof leadsModule.run>) => (seen.push(args[2]), leadsModule.run(...args)),
        };
        const collection = { truncatedByLimit: 3, searchLimitReached: true };
        runDefaultModules(createCatalog([spy]), ny.places, ny.quality, collection);
        expect(seen).toEqual([{ profile: ny.quality.profile, collection }]);
    });
});
