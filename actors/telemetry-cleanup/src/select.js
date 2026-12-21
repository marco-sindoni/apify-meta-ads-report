/**
 * Telemetry retention (spec 013 FR-011, research R4): which monthly telemetry datasets are expired.
 * A dataset `<prefix>-YYYY-MM` is expired from the first day of month YYYY-MM + keepMonths, so with 6 months the
 * current month and the 5 before it stay and no record is kept for much more than 6 months.
 *
 * @param {readonly string[]} names dataset names of the account
 * @param {string} prefix dataset prefix, e.g. "gmaps-report-telemetry"
 * @param {Date} now current time (UTC months)
 * @param {number} [keepMonths] months kept, current one included (default 6)
 * @returns {string[]} the expired names, oldest first
 */
export function selectExpired(names, prefix, now, keepMonths = 6) {
    const pattern = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-(\\d{4})-(\\d{2})$`);
    const current = now.getUTCFullYear() * 12 + now.getUTCMonth();
    return names
        .map((name) => {
            const match = pattern.exec(name);
            if (!match) return undefined;
            const month = Number(match[2]);
            if (month < 1 || month > 12) return undefined;
            return { name, index: Number(match[1]) * 12 + month - 1 };
        })
        .filter((d) => d !== undefined && current - d.index >= keepMonths)
        .sort((a, b) => a.index - b.index)
        .map((d) => d.name);
}

/**
 * Names of the monthly datasets that may be expired, newest first: months keepMonths … keepMonths + span − 1 before
 * the current one. The cleanup actor deletes them by name with the telemetry token, which has full access to the
 * datasets it created and to nothing else, so it needs neither listing nor full permissions (spec 013 T035).
 *
 * @param {string} prefix dataset prefix
 * @param {Date} now current time (UTC months)
 * @param {number} [keepMonths] months kept, current one included (default 6)
 * @param {number} [span] how many expired months to try (default 30)
 * @returns {string[]}
 */
export function expiredCandidates(prefix, now, keepMonths = 6, span = 30) {
    const current = now.getUTCFullYear() * 12 + now.getUTCMonth();
    return Array.from({ length: span }, (_, i) => {
        const index = current - keepMonths - i;
        return `${prefix}-${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
    });
}
