/**
 * Child process of sdk-integration.test.ts: a whole run with the real Apify SDK store and charger, local storage
 * and the SDK's simulated pay-per-event charging (ACTOR_TEST_PAY_PER_EVENT). Gateway and LLM are simulated.
 */
import { Actor, log } from 'apify';
import { createApifyCharger, createApifyOutputStore } from '../../src/output/index.js';
import { runActor } from '../../src/pipeline.js';
import { createFakeGateway } from '../acquire/fake-gateway.js';
import { FakeLlm } from '../compose/fake-llm.js';
import { newYorkRows } from '../data/helpers.js';

await Actor.init();
log.setLevel(log.LEVELS.WARNING);
const outcome = await runActor(JSON.parse(process.argv[2] ?? '{}'), {
    gateway: createFakeGateway({ datasets: { ny: newYorkRows() } }),
    llm: new FakeLlm([{ error: 'http' }, { error: 'http' }]),
    logger: log,
    output: createApifyOutputStore(),
    charger: createApifyCharger(),
    runId: 'local-test',
});
process.stdout.write(
    `OUTCOME ${JSON.stringify({ status: outcome.status, ...(outcome.status === 'failed' ? { message: outcome.message } : { placesAnalyzed: outcome.summary.placesAnalyzed, charged: outcome.charged }) })}\n`,
);
await Actor.exit({ exit: false });
