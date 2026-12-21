import { Actor } from 'apify';
import { EVENTS, type EventName } from './constants.js';

/** Prices and limit of this run, as the platform gives them (research R3, R4). */
export interface ChargerPricing {
    payPerEvent: boolean;
    /** USD per event; an event without a price is free. */
    prices: Record<string, number>;
    /** Infinity when the user set no limit. */
    maxTotalChargeUsd: number;
    /** Already charged in this run (before a restart, too). */
    chargedUsd: number;
}

/** Pay-per-event charging, injected so that every rule is testable without the platform (FR-016). */
export interface Charger {
    pricing(): ChargerPricing;
    /** Events of this type already charged in this run, kept across restarts by the SDK. */
    chargedCount(event: string): number;
    charge(event: string, count: number, idempotencyKey: string): Promise<{ chargedCount: number }>;
}

/** What should be charged for a delivered report (data-model.md ChargePlan). */
export interface ChargePlan {
    report: 0 | 1;
    placeAnalyzed: number;
    alreadyCharged: Record<EventName, number>;
    toCharge: Record<EventName, number>;
}

/** One report event, one event per analyzed place; none per place when no module ran (FR-010, FR-013, FR-014). */
export function chargePlan(
    placesAnalyzed: number,
    modulesRun: number,
    charger: Pick<Charger, 'chargedCount'>,
): ChargePlan {
    const report = 1 as const;
    const placeAnalyzed = modulesRun > 0 ? placesAnalyzed : 0;
    const alreadyCharged = {
        [EVENTS.report]: charger.chargedCount(EVENTS.report),
        [EVENTS.placeAnalyzed]: charger.chargedCount(EVENTS.placeAnalyzed),
    } as Record<EventName, number>;
    const toCharge = {
        [EVENTS.report]: Math.max(0, report - alreadyCharged[EVENTS.report]),
        [EVENTS.placeAnalyzed]: Math.max(0, placeAnalyzed - alreadyCharged[EVENTS.placeAnalyzed]),
    } as Record<EventName, number>;
    return { report, placeAnalyzed, alreadyCharged, toCharge };
}

export interface ChargeLine {
    event: EventName;
    requested: number;
    charged: number;
    error?: string;
}

export interface ChargeLogger {
    warning(message: string, data?: Record<string, unknown>): void;
    error(message: string, data?: Record<string, unknown>): void;
}

/**
 * Charges the plan: report first, then places (research R3). Never throws: a failed or partial charge is logged and
 * the run stays successful, the report is already delivered (FR-015).
 */
export async function chargeDelivered(
    plan: ChargePlan,
    charger: Charger,
    runId: string,
    logger: ChargeLogger,
): Promise<ChargeLine[]> {
    const lines: ChargeLine[] = [];
    const steps: [EventName, string][] = [
        [EVENTS.report, `${runId}-report`],
        [EVENTS.placeAnalyzed, `${runId}-places`],
    ];
    for (const [event, key] of steps) {
        const requested = plan.toCharge[event];
        if (requested === 0) {
            lines.push({ event, requested, charged: 0 });
            continue;
        }
        try {
            const { chargedCount } = await charger.charge(event, requested, key);
            lines.push({ event, requested, charged: chargedCount });
            if (chargedCount < requested) {
                logger.warning(`Charging limit reached: ${requested - chargedCount} "${event}" events not charged.`, {
                    event,
                    requested,
                    charged: chargedCount,
                });
            }
        } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            lines.push({ event, requested, charged: 0, error: message });
            logger.error(`Charging failed: ${requested} "${event}" events not charged. The report is delivered.`, {
                event,
                requested,
                error: message,
            });
        }
    }
    return lines;
}

/** Real charger on the SDK's charging manager (research R3). Excluded from unit tests. */
export function createApifyCharger(): Charger {
    return {
        pricing() {
            const manager = Actor.getChargingManager();
            const info = manager.getPricingInfo();
            const chargedUsd = Object.entries(info.perEventPrices).reduce(
                (sum, [event, price]) => sum + price * manager.getChargedEventCount(event),
                0,
            );
            return {
                payPerEvent: info.isPayPerEvent,
                prices: info.perEventPrices,
                maxTotalChargeUsd: info.maxTotalChargeUsd,
                chargedUsd,
            };
        },
        chargedCount: (event) => Actor.getChargingManager().getChargedEventCount(event),
        async charge(event, count, idempotencyKey) {
            const result = await Actor.charge({ eventName: event, count, idempotencyKey });
            return { chargedCount: result.chargedCount };
        },
    };
}
