import { describe, expect, it } from 'vitest';
import { readTelemetryConfig } from '../../src/telemetry/index.js';

describe('readTelemetryConfig (spec 013 FR-008)', () => {
    it('is off without variables, with no problem', () => {
        expect(readTelemetryConfig({})).toEqual({ problems: [] });
    });

    it('is off when switched off even with a token', () => {
        expect(readTelemetryConfig({ REPORT_TELEMETRY: 'off', REPORT_TELEMETRY_TOKEN: 't' }).config).toBeUndefined();
    });

    it('is on with the switch and the token, default prefix', () => {
        expect(readTelemetryConfig({ REPORT_TELEMETRY: 'on', REPORT_TELEMETRY_TOKEN: ' tok ' })).toEqual({
            config: { token: 'tok', prefix: 'meta-ads-report-telemetry' },
            problems: [],
        });
    });

    it('takes a custom prefix and the operator user', () => {
        const { config } = readTelemetryConfig({
            REPORT_TELEMETRY: 'ON',
            REPORT_TELEMETRY_TOKEN: 'tok',
            REPORT_TELEMETRY_DATASET_PREFIX: 'my-telemetry',
            REPORT_TELEMETRY_OPERATOR_USER_ID: 'u1',
        });
        expect(config).toEqual({ token: 'tok', prefix: 'my-telemetry', operatorUserId: 'u1' });
    });

    it('stays off without the token, and the problem names the variable but no secret', () => {
        const result = readTelemetryConfig({ REPORT_TELEMETRY: 'on' });
        expect(result.config).toBeUndefined();
        expect(result.problems).toEqual(['REPORT_TELEMETRY_TOKEN is missing']);
    });

    it('stays off with a bad prefix or a bad switch', () => {
        expect(
            readTelemetryConfig({
                REPORT_TELEMETRY: 'on',
                REPORT_TELEMETRY_TOKEN: 'tok',
                REPORT_TELEMETRY_DATASET_PREFIX: 'Bad Name',
            }).config,
        ).toBeUndefined();
        expect(readTelemetryConfig({ REPORT_TELEMETRY: 'yes', REPORT_TELEMETRY_TOKEN: 'tok' }).problems).toHaveLength(
            1,
        );
    });
});
