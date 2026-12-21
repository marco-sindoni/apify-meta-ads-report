import { detectAngles, detectOffers } from './offers.js';
import { isErrorRow, rowFormat, type RawFormat } from './raw-schema.js';
import { THRESHOLDS } from './thresholds.js';
import { PLATFORMS, type Ad, type AdFormat, type Platform } from './types.js';

/** Raw ads to `Ad` (spec 001 FR-009/FR-010, plan R4–R8). Pure; never throws on bad data. */

export interface NormalizeOptions {
    /** Moment the ads were collected (ISO 8601): end of the running time of active ads. */
    collectedAt: string;
    /** Max ads to keep after exclusions. Default: no limit. */
    maxAds?: number;
}

export interface NormalizeResult {
    ads: Ad[];
    rowsRead: number;
    rowsValid: number;
    rowsInvalid: number;
    excluded: { political: number; errors: number; duplicates: number };
    truncatedByLimit: number;
    notFoundSources: string[];
}

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const obj = (v: unknown): Obj => (isObj(v) ? v : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** First present value among snake_case and camelCase spellings. */
function field(o: Obj, ...names: string[]): unknown {
    for (const n of names) if (o[n] !== undefined && o[n] !== null) return o[n];
    return undefined;
}

function text(v: unknown): string | null {
    if (typeof v !== 'string') return null;
    const t = v.trim();
    return t === '' ? null : t;
}

function num(v: unknown): number | null {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && /^\d+(\.\d+)?$/.test(v.trim())) return Number(v);
    return null;
}

/** Keeps a link only when it is an absolute http/https URL. */
export function httpUrl(v: unknown): string | null {
    const value = text(v);
    if (value === null) return null;
    try {
        const { protocol } = new URL(value);
        return protocol === 'http:' || protocol === 'https:' ? value : null;
    } catch {
        return null;
    }
}

/** Host without `www.`, lower case; only for http/https URLs. */
export function domainOf(url: string | null): string | null {
    if (url === null) return null;
    try {
        return new URL(url).hostname.toLowerCase().replace(/^www\./, '') || null;
    } catch {
        return null;
    }
}

/** Ad trackers and link shorteners: the shop is in the address shown on the ad. */
const REDIRECT_HOST =
    /(^|\.)(doubleclick\.net|bit\.ly|tinyurl\.com|adjust\.com|onelink\.me|app\.link|l\.facebook\.com)$/;

/** Landing domain; for a redirect, the domain written on the ad when there is one. */
function landingDomainOf(url: string | null, shown: unknown): string | null {
    const domain = domainOf(url);
    if (domain === null || !REDIRECT_HOST.test(domain)) return domain;
    const caption = text(shown)?.replace(/^https?:\/\//i, '');
    const visible = caption && /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(caption) ? domainOf(`https://${caption}`) : null;
    return visible ?? domain;
}

/** Meta's dynamic-ad templates such as `{{product.name}}` are not real text (plan R4). */
const TEMPLATE = /\{\{[^}]*\}\}/;

function realText(v: unknown): string | null {
    const t = text(isObj(v) ? v.text : v);
    return t !== null && !TEMPLATE.test(t) ? t : null;
}

function cut(t: string | null): string | null {
    if (t === null) return null;
    return t.length > THRESHOLDS.maxTextLength ? `${t.slice(0, THRESHOLDS.maxTextLength - 1)}…` : t;
}

const isoDate = (unixSeconds: number): string => new Date(unixSeconds * 1000).toISOString().slice(0, 10);

const DAY_MS = 86_400_000;

function format(displayFormat: unknown): AdFormat {
    switch (typeof displayFormat === 'string' ? displayFormat.toUpperCase() : '') {
        case 'IMAGE':
            return 'image';
        case 'VIDEO':
            return 'video';
        case 'CAROUSEL':
        case 'MULTI_IMAGES':
            return 'carousel';
        case 'DCO':
        case 'DPA':
            return 'dynamic';
        default:
            return 'other';
    }
}

function platforms(v: unknown): Platform[] {
    const known = new Set<string>(PLATFORMS);
    const result = new Set<Platform>();
    for (const p of arr(v)) {
        if (typeof p !== 'string') continue;
        const key = p.toLowerCase();
        if (known.has(key)) result.add(key as Platform);
    }
    return [...result];
}

/** Meta's EU/UK transparency blocks (plan R7). */
function reach(row: Obj): Pick<Ad, 'euReach' | 'reachCountries' | 'ageGenderReach'> {
    const byLocation = obj(field(row, 'transparency_by_location', 'transparencyByLocation'));
    const blocks = [
        obj(field(byLocation, 'eu_transparency', 'euTransparency')),
        obj(field(byLocation, 'uk_transparency', 'ukTransparency')),
    ];
    const aaa = obj(field(row, 'aaa_info', 'aaaInfo'));
    if (Object.keys(blocks[0] ?? {}).length === 0 && Object.keys(aaa).length > 0) blocks[0] = aaa;

    let total: number | null = null;
    const countries = new Map<string, number>();
    const ages = new Map<string, { male: number; female: number; unknown: number }>();
    for (const block of blocks) {
        const blockTotal = num(field(block, 'eu_total_reach', 'euTotalReach', 'total_reach', 'totalReach'));
        if (blockTotal !== null) total = (total ?? 0) + blockTotal;
        for (const entry of arr(field(block, 'age_country_gender_reach_breakdown', 'ageCountryGenderReachBreakdown'))) {
            const e = obj(entry);
            const country = text(e.country);
            let countryReach = 0;
            for (const b of arr(field(e, 'age_gender_breakdowns', 'ageGenderBreakdowns'))) {
                const g = obj(b);
                const age = text(field(g, 'age_range', 'ageRange')) ?? 'Unknown';
                const male = num(g.male) ?? 0;
                const female = num(g.female) ?? 0;
                const unknown = num(g.unknown) ?? 0;
                countryReach += male + female + unknown;
                const a = ages.get(age) ?? { male: 0, female: 0, unknown: 0 };
                a.male += male;
                a.female += female;
                a.unknown += unknown;
                ages.set(age, a);
            }
            if (country !== null) countries.set(country, (countries.get(country) ?? 0) + countryReach);
        }
    }
    return {
        euReach: total,
        reachCountries: [...countries].map(([country, r]) => ({ country, reach: r })).sort((a, b) => b.reach - a.reach),
        ageGenderReach: [...ages].map(([age, g]) => ({ age, ...g })).sort((a, b) => a.age.localeCompare(b.age)),
    };
}

/** Political and social-issue ads (plan R8): category, or spend data that Meta only publishes for them. */
function isPolitical(row: Obj): boolean {
    const categories = arr(row.categories).filter((c): c is string => typeof c === 'string');
    if (categories.some((c) => c.toUpperCase().includes('POLITICAL'))) return true;
    const spend = field(row, 'spend');
    return isObj(spend) || (typeof spend === 'string' && spend.trim() !== '');
}

export function toAd(row: Obj, rawFormat: RawFormat, collectedAt: string): Ad {
    const snake = rawFormat === 'curious_coder';
    const snapshot = obj(row.snapshot);
    const cards = arr(snapshot.cards).map(obj);
    const firstCard = (snakeName: string, camelName: string) =>
        cards.map((c) => field(c, snakeName, camelName)).find((v) => realText(v) !== null);

    const id = String(snake ? row.ad_archive_id : row.adArchiveID);
    const startUnix = Number(snake ? row.start_date : row.startDate);
    const endUnix = num(field(row, 'end_date', 'endDate'));
    const active = field(row, 'is_active', 'isActive') === true;
    const collected = Date.parse(collectedAt);
    const endMs = active || endUnix === null ? collected : Math.min(endUnix * 1000, collected);
    const daysRunning = Math.max(1, Math.round((endMs - startUnix * 1000) / DAY_MS));

    const body = realText(snapshot.body) ?? realText(firstCard('body', 'body'));
    const title = realText(snapshot.title) ?? realText(firstCard('title', 'title'));
    const landingUrl =
        httpUrl(field(snapshot, 'link_url', 'linkUrl')) ?? httpUrl(firstCard('link_url', 'linkUrl') ?? null);
    const pageInfo = obj(obj(obj(field(row, 'advertiser')).ad_library_page_info).page_info);
    const branded = obj(field(snapshot, 'branded_content', 'brandedContent'));
    const allText = [body, title, realText(field(snapshot, 'link_description', 'linkDescription'))]
        .filter((t): t is string => t !== null)
        .join('\n');

    return {
        id,
        libraryUrl:
            httpUrl(field(row, 'ad_library_url', 'adLibraryUrl')) ?? `https://www.facebook.com/ads/library/?id=${id}`,
        advertiserId: String(snake ? row.page_id : row.pageID),
        advertiserName: String(snake ? row.page_name : row.pageName).trim(),
        advertiserCategory: text(arr(field(snapshot, 'page_categories', 'pageCategories'))[0]),
        igFollowers: num(pageInfo.ig_followers),
        pageLikes: num(field(snapshot, 'page_like_count', 'pageLikeCount')),
        startDate: isoDate(startUnix),
        endDate: endUnix === null ? null : isoDate(endUnix),
        active,
        daysRunning,
        platforms: platforms(field(row, 'publisher_platform', 'publisherPlatform')),
        format: format(field(snapshot, 'display_format', 'displayFormat')),
        text: cut(body),
        title: cut(title),
        cta: text(field(snapshot, 'cta_text', 'ctaText')),
        ctaType: text(field(snapshot, 'cta_type', 'ctaType')),
        landingDomain: landingDomainOf(
            landingUrl,
            field(snapshot, 'caption') ?? cards.map((c) => c.caption).find((c) => text(c) !== null),
        ),
        landingUrl,
        versions: Math.max(1, Math.round(num(field(row, 'collation_count', 'collationCount')) ?? 1)),
        ...reach(row),
        brandedPartner: text(field(branded, 'page_name', 'pageName')),
        offers: allText === '' ? [] : detectOffers(allText),
        angles: allText === '' ? [] : detectAngles(allText),
        inputUrl: text(field(row, 'url', 'inputUrl')),
    };
}

export function normalizeRows(rows: readonly unknown[], options: NormalizeOptions): NormalizeResult {
    const ads: Ad[] = [];
    const seen = new Set<string>();
    const excluded = { political: 0, errors: 0, duplicates: 0 };
    const notFound = new Set<string>();
    let rowsValid = 0;
    let rowsInvalid = 0;
    let truncatedByLimit = 0;

    for (const row of rows) {
        if (isErrorRow(row)) {
            excluded.errors++;
            if (typeof row.url === 'string' && row.url.trim() !== '') notFound.add(row.url.trim());
            continue;
        }
        const rawFormat = rowFormat(row);
        if (rawFormat === null) {
            rowsInvalid++;
            continue;
        }
        rowsValid++;
        const r = row as Obj;
        if (isPolitical(r)) {
            excluded.political++;
            continue;
        }
        const ad = toAd(r, rawFormat, options.collectedAt);
        if (seen.has(ad.id)) {
            excluded.duplicates++;
            continue;
        }
        seen.add(ad.id);
        if (options.maxAds !== undefined && ads.length >= options.maxAds) {
            truncatedByLimit++;
            continue;
        }
        ads.push(ad);
    }
    return {
        ads,
        rowsRead: rows.length,
        rowsValid,
        rowsInvalid,
        excluded,
        truncatedByLimit,
        notFoundSources: [...notFound],
    };
}
