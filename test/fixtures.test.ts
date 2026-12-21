import { describe, expect, it } from 'vitest';
import { curiousRows, officialRows } from './data/helpers.js';

/** Guards the shape of the real-run fixtures other tests rely on. */
describe('fixtures', () => {
    it('curious_coder: 120 ads and one private page, from a page search and a keyword search', () => {
        const rows = curiousRows();
        expect(rows).toHaveLength(121);
        expect(rows.filter((r) => 'error' in r)).toHaveLength(1);
        expect(rows.filter((r) => r.page_name === 'Gymshark')).toHaveLength(60);
        for (const r of rows.filter((x) => !('error' in x))) {
            for (const key of ['ad_archive_id', 'page_id', 'start_date', 'snapshot', 'url']) {
                expect(r).toHaveProperty(key);
            }
        }
    });

    it('apify official: 20 ads in the other format', () => {
        const rows = officialRows();
        expect(rows).toHaveLength(20);
        for (const r of rows) expect(r).toHaveProperty('adArchiveID');
    });
});
