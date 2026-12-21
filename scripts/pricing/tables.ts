import { format, resolveConfig } from 'prettier';
import { MEASURED, OPENROUTER, PRICES, SCRAPER, TIERS, type Tier } from './prices.js';

export type Mode = 'search' | 'dataset';
export const AD_COUNTS = [20, 100, 500] as const;

/** One row of the cost tables . */
export interface CostEstimate {
    ads: number;
    mode: Mode;
    tier: Tier;
    eventsUsd: number;
    scraperUsd: number;
    llmUsd: number;
    customerTotalUsd: number;
    /** Developer's net per report; 0 on the FREE tier (free-plan users bring no revenue and Apify pays their usage). */
    operatorNetUsd: number;
}

/** Developer's cost per report for a mode, with a safety factor on compute . */
export function operatorCostUsd(mode: Mode, computeFactor = 1): number {
    const compute = mode === 'search' ? MEASURED.computeSearchUsd : MEASURED.computeDatasetUsd;
    return compute * computeFactor + MEASURED.telemetryUsd;
}

export function costEstimate(ads: number, mode: Mode, tier: Tier, computeFactor = 1): CostEstimate {
    const eventsUsd = PRICES.events.report[tier] + ads * PRICES.events.adAnalyzed[tier];
    // One source (a page or a keyword) at its worst: the scraper may bill some ads over the limit.
    const scraperUsd =
        mode === 'search' ? (ads + SCRAPER.overshootPerSource) * SCRAPER.adScrapedUsd + SCRAPER.startUsd : 0;
    const llmUsd = MEASURED.llmUsd * OPENROUTER.tokenCostMultiplier[tier] + OPENROUTER.actorStartUsd[tier];
    const operatorNetUsd =
        tier === 'FREE' ? 0 : PRICES.developerShare * eventsUsd - operatorCostUsd(mode, computeFactor);
    return {
        ads,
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
        AD_COUNTS.flatMap((ads) =>
            (['search', 'dataset'] as const).map((mode) => costEstimate(ads, mode, tier, computeFactor)),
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
        '| Livello | `report` | `ad-analyzed` | Scraper per annuncio |',
        '|---|---|---|---|',
    ];
    for (const tier of TIERS) {
        lines.push(
            `| ${tier} | ${usd('it', PRICES.events.report[tier], 2)} | ${usd('it', PRICES.events.adAnalyzed[tier], 4)} | ${usd('it', SCRAPER.adScrapedUsd, 5)} |`,
        );
    }
    lines.push(
        '',
        '| Livello | Annunci | Eventi | Scraper | LLM | Totale cliente (ricerca) | Totale cliente (dataset) | Netto gestore (ricerca) | Netto gestore (dataset) |',
        '|---|---|---|---|---|---|---|---|---|',
    );
    for (const tier of TIERS) {
        for (const ads of AD_COUNTS) {
            const s = costEstimate(ads, 'search', tier);
            const d = costEstimate(ads, 'dataset', tier);
            const net = (e: CostEstimate) => (tier === 'FREE' ? '— (piano gratuito)' : usd('it', e.operatorNetUsd));
            lines.push(
                `| ${tier} | ${count('it', ads)} | ${usd('it', s.eventsUsd)} | ${usd('it', s.scraperUsd)} | ${usd('it', s.llmUsd)} | ${usd('it', s.customerTotalUsd)} | ${usd('it', d.customerTotalUsd)} | ${net(s)} | ${net(d)} |`,
            );
        }
    }
    return lines.join('\n');
}

/** English table for README.md: what a customer on the free plan pays, with the scraper apart. */
export function englishTable(): string {
    const lines: string[] = [
        '| Ads | Report events | Ad Library scraper (new search only) | AI | Total, new search | Total, your own dataset |',
        '|---|---|---|---|---|---|',
    ];
    for (const ads of AD_COUNTS) {
        const s = costEstimate(ads, 'search', 'FREE');
        const d = costEstimate(ads, 'dataset', 'FREE');
        lines.push(
            `| ${count('en', ads)} | ${usd('en', s.eventsUsd)} | ${usd('en', s.scraperUsd)} | ${usd('en', s.llmUsd)} | ${usd('en', s.customerTotalUsd)} | ${usd('en', d.customerTotalUsd)} |`,
        );
    }
    const e = PRICES.events;
    lines.push(
        '',
        `Prices on the Apify free plan. Paid plans get Store discounts: report ${usd('en', e.report.GOLD, 2)}–${usd('en', e.report.BRONZE, 2)}, ` +
            `${usd('en', e.adAnalyzed.GOLD, 4)}–${usd('en', e.adAnalyzed.BRONZE, 4)} per ad, ` +
            `the scraper costs ${usd('en', SCRAPER.adScrapedUsd, 5)} per ad on every plan and may return, and bill, up to ${SCRAPER.overshootPerSource} ads more than the limit of each page or keyword (counted once in the table). ` +
            `Scraper price as listed by its developer on ${SCRAPER.readAt}; AI cost is the highest measured on real runs, at the free-plan rate of Apify's OpenRouter Actor (10× its paid-plan rate).`,
    );
    return lines.join('\n');
}

export const START = '<!-- pricing:start -->';
export const END = '<!-- pricing:end -->';

/** Reads the block between the markers; throws if the markers are missing. */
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
