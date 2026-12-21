import { buildReportApp } from '../../scripts/build-report-app.js';

/** Builds the report page code once per test run (research R10). */
export default async function setup(): Promise<void> {
    await buildReportApp();
}
