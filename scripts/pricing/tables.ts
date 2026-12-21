import { format, resolveConfig } from 'prettier';
import { MEASURED, OPENROUTER, PRICES, SCRAPER, TIERS, type Tier } from './prices.js';

export type Mode = 'search' | 'dataset';
export const PLACE_COUNTS = [10, 100, 1000] as const;

/** One row of the cost tables (data-model.md CostEstimate). */
export interface CostEstimate {
    places: number;
    mode: Mode;
    tier: Tier;
    eventsUsd: number;
    scraperUsd: number;
    llmUsd: number;
    customerTotalUsd: number;
    /** Developer's net per report; 0 on the FREE tier (free-plan users bring no revenue and Apify pays their usage). */
    operatorNetUsd: number;
}

/** Developer's cost per report for a mode, with a safety factor on compute (FR-003 uses 3). */
export function operatorCostUsd(mode: Mode, computeFactor = 1): number {
    const compute = mode === 'search' ? MEASURED.computeSearchUsd : MEASURED.computeDatasetUsd;
    return compute * computeFactor + MEASURED.telemetryUsd;
}

export function costEstimate(places: number, mode: Mode, tier: Tier, computeFactor = 1): CostEstimate {
    const eventsUsd = PRICES.events.report[tier] + places * PRICES.events.placeAnalyzed[tier];
    const scraperUsd = mode === 'search' ? places * SCRAPER.placeScraped[tier] : 0;
    const llmUsd = MEASURED.llmUsd * OPENROUTER.tokenCostMultiplier[tier] + OPENROUTER.actorStartUsd[tier];
    const operatorNetUsd =
        tier === 'FREE' ? 0 : PRICES.developerShare * eventsUsd - operatorCostUsd(mode, computeFactor);
    return {
        places,
        mode,
        tier,
        eventsUsd,
        scraperUsd,
        llmUsd,
        customerTotalUsd: eventsUsd + scraperUsd + llmUsd,
        operatorNetUsd,
    };
}

export function costEstimates(computeFactor = 1): CostEstimate[] {
    return TIERS.flatMap((tier) =>
        PLACE_COUNTS.flatMap((places) =>
            (['search', 'dataset'] as const).map((mode) => costEstimate(places, mode, tier, computeFactor)),
        ),
    );
}

type Locale = 'it' | 'en';
const usd = (locale: Locale, value: number, digits = 3) => {
    const n = new Intl.NumberFormat(locale === 'it' ? 'it-IT' : 'en-US', {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
    }).format(value);
    return locale === 'it' ? `${n} $` : `$${n}`;
};
const count = (locale: Locale, value: number) =>
    new Intl.NumberFormat(locale === 'it' ? 'it-IT' : 'en-US').format(value);

/** Italian tables for docs/prezzi.md: prices per tier, then cost and margin per tier and size. */
export function italianTables(): string {
    const lines: string[] = [
        `Listino approvato il ${PRICES.listedAt}; prezzi dello scraper letti il ${SCRAPER.readAt}.`,
        '',
        '| Livello | `report` | `place-analyzed` | Scraper per attività |',
        '|---|---|---|---|',
    ];
    for (const tier of TIERS) {
        lines.push(
            `| ${tier} | ${usd('it', PRICES.events.report[tier], 2)} | ${usd('it', PRICES.events.placeAnalyzed[tier], 4)} | ${usd('it', SCRAPER.placeScraped[tier], 4)} |`,
        );
    }
    lines.push(
        '',
        '| Livello | Attività | Eventi | Scraper | LLM | Totale cliente (ricerca) | Totale cliente (dataset) | Netto gestore (ricerca) | Netto gestore (dataset) |',
        '|---|---|---|---|---|---|---|---|---|',
    );
    for (const tier of TIERS) {
        for (const places of PLACE_COUNTS) {
            const s = costEstimate(places, 'search', tier);
            const d = costEstimate(places, 'dataset', tier);
            const net = (e: CostEstimate) => (tier === 'FREE' ? '— (piano gratuito)' : usd('it', e.operatorNetUsd));
            lines.push(
                `| ${tier} | ${count('it', places)} | ${usd('it', s.eventsUsd)} | ${usd('it', s.scraperUsd)} | ${usd('it', s.llmUsd)} | ${usd('it', s.customerTotalUsd)} | ${usd('it', d.customerTotalUsd)} | ${net(s)} | ${net(d)} |`,
            );
        }
    }
    return lines.join('\n');
}

/** English table for README.md: what a customer on the free plan pays, with the scraper apart. */
export function englishTable(): string {
    const lines: string[] = [
        '| Places | Report events | Google Maps Scraper (new search only) | AI | Total, new search | Total, your own dataset |',
        '|---|---|---|---|---|---|',
    ];
    for (const places of PLACE_COUNTS) {
        const s = costEstimate(places, 'search', 'FREE');
        const d = costEstimate(places, 'dataset', 'FREE');
        lines.push(
            `| ${count('en', places)} | ${usd('en', s.eventsUsd)} | ${usd('en', s.scraperUsd)} | ${usd('en', s.llmUsd)} | ${usd('en', s.customerTotalUsd)} | ${usd('en', d.customerTotalUsd)} |`,
        );
    }
    const e = PRICES.events;
    lines.push(
        '',
        `Prices on the Apify free plan. Paid plans get Store discounts: report ${usd('en', e.report.GOLD, 2)}–${usd('en', e.report.BRONZE, 2)}, ` +
            `${usd('en', e.placeAnalyzed.GOLD, 4)}–${usd('en', e.placeAnalyzed.BRONZE, 4)} per place, ` +
            `scraper ${usd('en', SCRAPER.placeScraped.GOLD, 4)}–${usd('en', SCRAPER.placeScraped.BRONZE, 4)} per place. ` +
            `Scraper prices as listed by its developer on ${SCRAPER.readAt}; AI cost is the highest measured on real runs, at the free-plan rate of Apify's OpenRouter Actor (10× its paid-plan rate).`,
    );
    return lines.join('\n');
}

export const START = '<!-- pricing:start -->';
export const END = '<!-- pricing:end -->';

/** Replaces the block between the markers; throws if the markers are missing. */
export function replaceBlock(text: string, block: string): string {
    const start = text.indexOf(START);
    const end = text.indexOf(END);
    if (start < 0 || end < start) throw new Error('pricing markers not found');
    return `${text.slice(0, start + START.length)}\n${block}\n${text.slice(end)}`;
}

/** The file with its pricing block regenerated, formatted with the repository's Prettier settings. */
export async function withTables(path: string, text: string, block: string): Promise<string> {
    const options = (await resolveConfig(path)) ?? {};
    return format(replaceBlock(text, block), { ...options, filepath: path });
}

/** Files and blocks written by build-tables.ts. */
export const TARGETS = [
    { file: 'docs/prezzi.md', block: italianTables },
    { file: 'README.md', block: englishTable },
] as const;
