/**
 * Redaction of free text before it reaches the telemetry record (spec 013 FR-005, research R8): no e-mail
 * addresses, no phone numbers, links cut to their domain, no control characters, length capped.
 */

export const TELEMETRY_TEXT_MAX = 500;

// Control characters are exactly what this pattern is for.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g;
const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/giu;
const URL = /\b(?:https?:\/\/|www\.)([^\s/?#:]+)[^\s]*/gi;
/** A run of digits with single separators between them; `+` or `(` may open it. */
const DIGIT_RUN = /(?:\+|\(\+?)?\d(?:[ .\-/()]{0,2}\d)+/g;

function isPhone(match: string): boolean {
    const digits = match.replace(/\D/g, '');
    if (match.startsWith('+') && digits.length >= 7) return true;
    if (digits.length < 9) return false;
    // Lists of postcodes ("20121 20122") or years are not phone numbers.
    const groups = match.split(/[^\d]+/).filter(Boolean);
    if (groups.length > 1 && groups.every((g) => g.length === 5 || g.length === 4)) return false;
    return true;
}

const domainOf = (host: string) => host.replace(/^www\./i, '').toLowerCase();

export function redact(text: string, max: number = TELEMETRY_TEXT_MAX): string {
    let out = text.replace(CONTROL, ' ');
    out = out.replace(EMAIL, '[email]');
    out = out.replace(URL, (_m, host: string) => `[link ${domainOf(host)}]`);
    out = out.replace(DIGIT_RUN, (m) => (isPhone(m) ? '[phone]' : m));
    out = out.replace(/\s+/g, ' ').trim();
    return out.length > max ? `${out.slice(0, max - 1)}…` : out;
}

/** `redact` on every string inside plain values, objects and lists (module settings). */
export function redactDeep(value: unknown, max: number = TELEMETRY_TEXT_MAX): unknown {
    if (typeof value === 'string') return redact(value, max);
    if (Array.isArray(value)) return value.map((v) => redactDeep(v, max));
    if (value !== null && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redactDeep(v, max)]));
    }
    return value;
}
