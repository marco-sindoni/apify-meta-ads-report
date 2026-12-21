/**
 * Manual check (spec 001, SC-005): validates a Google Maps Scraper JSON export and prints the outcome.
 * Usage: npx tsx scripts/validate-file.ts <file.json> [maxPlaces]
 */
import { readFileSync } from 'node:fs';
import { validateAndNormalize } from '../src/data/index.js';

function main(argv: string[]): number {
    const [file, maxArg] = argv;
    if (!file) {
        console.error('Usage: npx tsx scripts/validate-file.ts <file.json> [maxPlaces]');
        return 2;
    }
    const data: unknown = JSON.parse(readFileSync(file, 'utf8'));
    if (!Array.isArray(data)) {
        console.error(`${file}: expected a JSON array of rows.`);
        return 2;
    }

    const started = performance.now();
    const result = validateAndNormalize(data, maxArg === undefined ? {} : { maxPlaces: Number(maxArg) });
    const elapsed = performance.now() - started;

    if (result.status === 'rejected') {
        console.log(`REJECTED (${result.reason})`);
        console.log(result.message);
        console.log(JSON.stringify(result.details));
        return 1;
    }

    const { quality: q } = result;
    const pct = (x: number) => `${Math.round(x * 100)}%`;
    console.log(`ACCEPTED: ${result.places.length} places in ${elapsed.toFixed(1)} ms`);
    console.log(`Rows: ${q.rowsRead} read, ${q.rowsValid} valid, ${q.rowsInvalid} invalid`);
    console.log(
        `Excluded: ${q.excluded.permanentlyClosed} permanently closed, ${q.excluded.temporarilyClosed} temporarily closed, ` +
            `${q.excluded.duplicates} duplicates; ${q.truncatedByLimit} over the limit`,
    );
    console.log(`Language: ${q.profile.language}`);
    console.log(
        'Coverage: ' +
            Object.entries(q.profile.coverage)
                .map(([field, value]) => `${field} ${pct(value)}`)
                .join(', '),
    );
    for (const [id, m] of Object.entries(q.modules)) {
        console.log(`Module ${id}: ${m.available ? 'available' : `unavailable - ${m.reason}`}`);
    }
    const w = q.hoursWarnings;
    console.log(
        `Opening hours: ${w.placesWithUnknownDays} places with unknown days, ` +
            `${w.placesWithRepeatedDays} with repeated days` +
            (w.unknownSamples.length ? `; examples: ${w.unknownSamples.map((s) => JSON.stringify(s)).join(', ')}` : ''),
    );
    return 0;
}

process.exitCode = main(process.argv.slice(2));
