import { describe, expect, it } from 'vitest';
import { buildPlacesDetail, type PlacesDetail } from '../../src/output/details.js';
import { runActor, runPipeline } from '../../src/pipeline.js';
import { newYorkRows } from '../data/helpers.js';
import { actorDeps } from './fakes.js';

async function rendered(datasetId: string, datasets?: Record<string, unknown[]>) {
    const outcome = await runPipeline({ datasetId, maxPlaces: 1000 }, actorDeps(datasets ? { datasets } : {}).deps);
    if (outcome.status !== 'rendered') throw new Error('not rendered');
    return outcome;
}

describe('places.json (US4, FR-002)', () => {
    it('has one entry per analyzed place with normalized fields and the lead results', async () => {
        const { deps, output } = actorDeps();
        await runActor({ datasetId: 'milano' }, deps);
        const detail = JSON.parse(output.records.get('places.json')?.value ?? '{}') as PlacesDetail;
        const r = await rendered('milano');
        expect(detail.formatVersion).toBe(1);
        expect(detail.places).toHaveLength(r.places.length);
        expect(detail.counts).toEqual({
            analyzed: r.places.length,
            rowsRead: r.quality.rowsRead,
            invalid: r.quality.rowsInvalid,
            permanentlyClosed: r.quality.excluded.permanentlyClosed,
            temporarilyClosed: r.quality.excluded.temporarilyClosed,
            duplicates: r.quality.excluded.duplicates,
            overLimit: r.quality.truncatedByLimit,
        });
        const leads = r.composition.store.get('leads.all') as {
            id: string;
            rank: number;
            score: number;
            gaps: { code: string }[];
            possibleChain: boolean;
        }[];
        const byId = new Map(detail.places.map((p) => [p.id, p]));
        for (const lead of leads) {
            expect(byId.get(lead.id)?.results.leads).toEqual({
                rank: lead.rank,
                score: lead.score,
                gaps: lead.gaps.map((g) => g.code),
                possibleChain: lead.possibleChain,
            });
        }
        const leadIds = new Set(leads.map((l) => l.id));
        for (const place of detail.places.filter((p) => !leadIds.has(p.id ?? ''))) {
            expect(place.results.leads).toBeUndefined();
        }
        // Zone of every place from the internal density table (spec 007).
        const zones = new Set((r.composition.store.get('density.zones') as { ref: string }[]).map((z) => z.ref));
        for (const place of detail.places) {
            expect(zones.has(String((place.results.density as { zone?: unknown } | undefined)?.zone))).toBe(true);
        }
        expect(detail.places.every((p) => 'postalCode' in p && 'neighborhood' in p)).toBe(true);
        // Opening hours figures of every place from the internal hours table (spec 008).
        for (const place of detail.places) {
            expect(Object.keys(place.results.hours ?? {})).toEqual([
                'weeklyHours',
                'hoursComplete',
                'sunday',
                'late',
                'allDay',
                'bandsCovered',
            ]);
        }
        const first = detail.places[0];
        expect(first).toEqual(
            expect.objectContaining({
                name: expect.any(String),
                address: expect.any(String),
                mapsUrl: expect.stringMatching(/^https:/),
                hours: expect.anything(),
            }),
        );
    });

    it('stays under 8 MB with 2.000 rows read and drops serviceHours and attributes over the cap', async () => {
        const base = newYorkRows();
        const rows = Array.from({ length: 20 }, (_, k) =>
            base.map((r) => ({ ...r, placeId: `${String(r.placeId)}-${k}` })),
        ).flat();
        const r = await rendered('big', { big: rows });
        const full = buildPlacesDetail({ ...r });
        expect(full.trimmed).toBe(false);
        expect(Buffer.byteLength(full.json, 'utf8')).toBeLessThan(8_000_000);
        const small = buildPlacesDetail({ ...r, maxBytes: 1000 });
        expect(small.trimmed).toBe(true);
        expect(small.detail.places.every((p) => !('serviceHours' in p) && !('attributes' in p))).toBe(true);
    });
});
