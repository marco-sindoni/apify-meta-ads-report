import { describe, expect, it } from 'vitest';
import type { AcceptedResult } from '../../src/data/types.js';
import { runLeads } from '../../src/modules/leads/index.js';
import { LeadSchema, type Lead } from '../../src/modules/leads/schema.js';
import { milanoRows, newYorkRows } from '../data/helpers.js';
import { milano, newYork, params } from './helpers.js';

type Raw = Record<string, unknown>;

/** Independent computation from the raw scraper rows, straight from FR-010/FR-011 (SC-001). */
function expectedLeads(rows: Raw[]): Map<string, string[]> {
    const out = new Map<string, string[]>();
    for (const r of rows) {
        if (r.permanentlyClosed || r.temporarilyClosed) continue;
        const hours = r.openingHours as unknown[] | undefined;
        const rating = r.totalScore as number | null | undefined;
        const reviews = r.reviewsCount as number | null | undefined;
        const gaps = [
            !r.website && 'noWebsite',
            r.claimThisBusiness === true && 'unclaimed',
            !r.phone && 'noPhone',
            !(hours && hours.length > 0) && 'noHours',
            rating != null && rating < 4 && reviews != null && reviews >= 20 && 'lowRating',
        ].filter((g): g is string => typeof g === 'string');
        if (gaps.length > 0) out.set(r.placeId as string, gaps.sort());
    }
    return out;
}

function check(name: string, result: AcceptedResult, rows: Raw[], count: number) {
    describe(`${name} leads`, () => {
        const leads = runLeads(result.places, params(), { profile: result.quality.profile }).tables.all as Lead[];

        it(`finds ${count} leads, the same places and gaps as the independent computation`, () => {
            expect(leads).toHaveLength(count);
            const actual = new Map(leads.map((l) => [l.id, l.gaps.map((g) => g.code).sort()]));
            expect(actual).toEqual(expectedLeads(rows));
        });

        it('returns complete rows (data-model.md Lead) in score order', () => {
            for (const l of leads) expect(LeadSchema.safeParse(l).success).toBe(true);
            for (let i = 1; i < leads.length; i++) {
                expect((leads[i - 1] as Lead).score).toBeGreaterThanOrEqual((leads[i] as Lead).score);
            }
        });

        it('is deterministic', () => {
            const again = runLeads(result.places, params(), { profile: result.quality.profile });
            expect(again.tables.all).toEqual(leads);
        });
    });
}

const mi = milano();
const ny = newYork();
check('Milano', mi, milanoRows(), 40);
check('New York', ny, newYorkRows(), 24);

describe('real-data scenarios (US1)', () => {
    it('Milano: Bosco Verticale (1287 reviews, no website) ranks before Farmacia Municipale 5', () => {
        const leads = runLeads(mi.places, params(), { profile: mi.quality.profile }).tables.all as Lead[];
        const pos = (prefix: string) => leads.findIndex((l) => l.name.startsWith(prefix));
        expect(pos('Ristorante Bosco Verticale')).toBeGreaterThanOrEqual(0);
        expect(pos('Ristorante Bosco Verticale')).toBeLessThan(pos('Farmacia Municipale 5'));
    });

    it("New York: Dunkin' places are possible chains, nothing else is", () => {
        const leads = runLeads(ny.places, params(), { profile: ny.quality.profile }).tables.all as Lead[];
        expect(leads.filter((l) => l.name === "Dunkin'")).toHaveLength(3);
        for (const l of leads) expect(l.possibleChain).toBe(l.name === "Dunkin'");
    });

    it('top 10 of each fixture all have gaps and a readable reason (SC-002, SC-003)', () => {
        for (const r of [mi, ny]) {
            const top = (runLeads(r.places, params(), { profile: r.quality.profile }).tables.all as Lead[]).slice(
                0,
                10,
            );
            for (const l of top) {
                expect(l.gaps.length).toBeGreaterThan(0);
                expect(l.gaps.every((g) => g.label.length > 0)).toBe(true);
            }
        }
    });
});
