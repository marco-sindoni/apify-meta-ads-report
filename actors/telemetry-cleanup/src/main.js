import { Actor, log } from 'apify';
import { expiredCandidates } from './select.js';

/**
 * Monthly cleanup of the telemetry datasets (spec 013 FR-011), started by an Apify schedule. It uses the telemetry
 * token (secret env REPORT_TELEMETRY_TOKEN), which has full access to the datasets it created and to nothing else:
 * no listing, no full permissions. Datasets of months already deleted or never created are skipped.
 */
await Actor.init();

const input = (await Actor.getInput()) ?? {};
const prefix = typeof input.prefix === 'string' && input.prefix ? input.prefix : 'gmaps-report-telemetry';
const keepMonths = Number.isInteger(input.keepMonths) && input.keepMonths > 0 ? input.keepMonths : 6;
const token = globalThis.process?.env?.REPORT_TELEMETRY_TOKEN;
if (!token) await Actor.fail('REPORT_TELEMETRY_TOKEN is missing.');

const client = Actor.newClient({ token, maxRetries: 2 });
const deleted = [];
const failures = [];
for (const name of expiredCandidates(prefix, new Date(), keepMonths)) {
    try {
        const dataset = await client.dataset(`~${name}`).get();
        if (!dataset) continue;
        await client.dataset(dataset.id).delete();
        deleted.push(name);
        log.info(`Deleted ${name} (${dataset.itemCount} records)`);
    } catch (err) {
        failures.push(name);
        log.error(`Could not delete ${name}: ${err instanceof Error ? err.message : String(err)}`);
    }
}

if (failures.length > 0) await Actor.fail(`Could not delete ${failures.length} expired telemetry dataset(s).`);
await Actor.exit(`Deleted ${deleted.length} expired telemetry dataset(s).`);
