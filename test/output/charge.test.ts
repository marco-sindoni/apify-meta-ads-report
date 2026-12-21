import { describe, expect, it } from 'vitest';
import { chargeDelivered, chargePlan } from '../../src/output/charge.js';
import { FakeCharger, recordingLogger } from './fakes.js';

describe('charge plan (FR-010, FR-013, FR-014)', () => {
    it('plans one report and one event per analyzed place', () => {
        const plan = chargePlan(87, 1, new FakeCharger());
        expect(plan.toCharge).toEqual({ report: 1, 'place-analyzed': 87 });
    });

    it('plans only the report when no module ran', () => {
        expect(chargePlan(87, 0, new FakeCharger()).toCharge).toEqual({ report: 1, 'place-analyzed': 0 });
    });

    it('subtracts events already charged in this run, never below zero', () => {
        const charger = new FakeCharger();
        charger.counts.report = 1;
        charger.counts['place-analyzed'] = 50;
        expect(chargePlan(87, 1, charger).toCharge).toEqual({ report: 0, 'place-analyzed': 37 });
        charger.counts['place-analyzed'] = 120;
        expect(chargePlan(87, 1, charger).toCharge).toEqual({ report: 0, 'place-analyzed': 0 });
    });
});

describe('charging (FR-015, research R3)', () => {
    it('charges the report first, then the places', async () => {
        const charger = new FakeCharger();
        const { logger, lines } = recordingLogger();
        const result = await chargeDelivered(chargePlan(87, 1, charger), charger, 'run1', logger);
        expect(charger.charges.map((c) => [c.event, c.charged])).toEqual([
            ['report', 1],
            ['place-analyzed', 87],
        ]);
        expect(result).toEqual([
            { event: 'report', requested: 1, charged: 1 },
            { event: 'place-analyzed', requested: 87, charged: 87 },
        ]);
        expect(lines).toEqual([]);
    });

    it('logs the events left uncharged at the limit', async () => {
        const charger = new FakeCharger(true, undefined, 0.8);
        const { logger, lines } = recordingLogger();
        const result = await chargeDelivered(chargePlan(87, 1, charger), charger, 'run1', logger);
        expect(result[1]).toEqual({ event: 'place-analyzed', requested: 87, charged: 30 });
        expect(lines).toContain('warning Charging limit reached: 57 "place-analyzed" events not charged.');
    });

    it('never throws when charging fails', async () => {
        const charger = new FakeCharger();
        charger.throwOn = 'report';
        const { logger, lines } = recordingLogger();
        const result = await chargeDelivered(chargePlan(10, 1, charger), charger, 'run1', logger);
        expect(result[0]).toMatchObject({ event: 'report', charged: 0, error: expect.stringContaining('simulated') });
        expect(result[1]).toEqual({ event: 'place-analyzed', requested: 10, charged: 10 });
        expect(lines[0]).toMatch(/^error Charging failed: 1 "report" events not charged/);
    });
});
