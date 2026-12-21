/**
 * Expired monthly telemetry datasets: `<prefix>-YYYY-MM` is expired from the first day of month YYYY-MM + keepMonths
 * (6: the current month and the 5 before it stay). Same rule as the private actor `gmaps-report-telemetry-cleanup`
 * of the first project, which deletes ours too, started by its own schedule with our prefix.
 */
export function selectExpired(names: readonly string[], prefix: string, now: Date, keepMonths = 6): string[] {
    const current = now.getUTCFullYear() * 12 + now.getUTCMonth();
    const age = (name: string) => {
        if (!name.startsWith(`${prefix}-`)) return -1;
        const month = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(name.slice(prefix.length + 1));
        return month ? current - (Number(month[1]) * 12 + Number(month[2]) - 1) : -1;
    };
    return names.filter((n) => age(n) >= keepMonths).sort();
}
