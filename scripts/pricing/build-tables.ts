/**
 * Writes the generated pricing tables into docs/prezzi.md (Italian) and README.md (English), between
 * `<!-- pricing:start -->` and `<!-- pricing:end -->` (spec 010, research R2).
 * Usage: npx tsx scripts/pricing/build-tables.ts [--check]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { TARGETS, withTables } from './tables.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const check = process.argv.includes('--check');
let stale = 0;
for (const target of TARGETS) {
    const path = root + target.file;
    const text = readFileSync(path, 'utf8');
    const next = await withTables(path, text, target.block());
    if (next === text) continue;
    if (check) {
        console.error(`${target.file}: pricing table is stale, run npx tsx scripts/pricing/build-tables.ts`);
        stale++;
    } else {
        writeFileSync(path, next);
        console.log(`${target.file}: pricing table updated`);
    }
}
process.exit(stale ? 1 : 0);
