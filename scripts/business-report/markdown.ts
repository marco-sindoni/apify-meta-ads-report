/**
 * Short summary of the business report (spec 015 FR-003, contracts/business-report.md): the text Claude uses in
 * the chat reply. Customer text never appears here.
 */
import { int, pct, periodName, usd, usdRange } from './html.js';
import type { ReportData } from './metrics.js';

export function renderReportMarkdown(data: ReportData): string {
    const h = data.headline;
    const cmp = h.comparison;
    const vs = (current: string, previous: string) => (cmp ? `${current} (periodo precedente: ${previous})` : current);
    const lines = [`# Andamento ${periodName(data.meta.from, data.meta.to)}`, ''];
    lines.push(`- Utenti negli ultimi 30 giorni: ${int(h.users30Days)} (totali ${int(data.store.totalUsers)})`);
    if (h.customerRuns === null) {
        lines.push('- Run dei clienti: telemetria non disponibile');
    } else {
        lines.push(
            `- Run dei clienti: ${vs(int(h.customerRuns), int(cmp?.customerRuns.previous ?? 0))}, riuscite ${vs(pct(h.successRate), pct(cmp?.successRate.previous ?? null))}`,
        );
    }
    if (h.revenue) {
        lines.push(
            `- Ricavo stimato: ${usdRange(h.revenue.grossMinUsd, h.revenue.grossMaxUsd)} lordi, per te ${usdRange(h.revenue.netMinUsd, h.revenue.netMaxUsd)}`,
        );
    }
    if (data.costs.llmAvgUsd !== null) lines.push(`- Costo IA medio per run: ${usd(data.costs.llmAvgUsd)}`);
    const u = data.costs.usage;
    if (u) {
        lines.push(
            `- Spesa del tuo account nel ciclo: ${usd(u.totalUsd)}${u.maxMonthlyUsageUsd ? ` su ${usd(u.maxMonthlyUsageUsd)} di limite` : ''}`,
        );
    }
    if (!cmp) lines.push('- Nessun confronto con il periodo precedente');
    const notes = [
        ...data.meta.notes,
        ...(data.meta.excludeDays.length ? [`Giorni esclusi: ${data.meta.excludeDays.join(', ')}.`] : []),
    ];
    if (notes.length) lines.push('', `Note: ${notes.join(' ')}`);
    lines.push('');
    return lines.join('\n');
}
