/** Telemetry configuration from the actor environment (spec 013, data-model.md TelemetryConfig). */

export const TELEMETRY_ENV = {
    switch: 'REPORT_TELEMETRY',
    token: 'REPORT_TELEMETRY_TOKEN',
    prefix: 'REPORT_TELEMETRY_DATASET_PREFIX',
    operator: 'REPORT_TELEMETRY_OPERATOR_USER_ID',
} as const;

export const DEFAULT_TELEMETRY_PREFIX = 'meta-ads-report-telemetry';

export interface TelemetryConfig {
    /** Operator's scoped token: may only create datasets (research R2). Never logged. */
    token: string;
    prefix: string;
    operatorUserId?: string;
}

export interface TelemetryConfigResult {
    config?: TelemetryConfig;
    /** Why telemetry is off although requested, for the log (never secrets). */
    problems: string[];
}

/** Off unless `REPORT_TELEMETRY=on` and the token is present (FR-008). */
export function readTelemetryConfig(env: Record<string, string | undefined>): TelemetryConfigResult {
    const problems: string[] = [];
    const switchValue = (env[TELEMETRY_ENV.switch] ?? 'off').trim().toLowerCase();
    if (!['on', 'off', ''].includes(switchValue)) problems.push(`${TELEMETRY_ENV.switch} must be "on" or "off"`);
    const token = env[TELEMETRY_ENV.token]?.trim() || undefined;
    const prefix = env[TELEMETRY_ENV.prefix]?.trim() || DEFAULT_TELEMETRY_PREFIX;
    if (!/^[a-z0-9-]{1,50}$/.test(prefix)) problems.push(`${TELEMETRY_ENV.prefix} must use a-z, 0-9 and "-" only`);
    const operatorUserId = env[TELEMETRY_ENV.operator]?.trim() || undefined;
    if (switchValue !== 'on') return { problems };
    if (!token) problems.push(`${TELEMETRY_ENV.token} is missing`);
    if (!token || problems.length > 0) return { problems };
    return { config: { token, prefix, ...(operatorUserId ? { operatorUserId } : {}) }, problems };
}
