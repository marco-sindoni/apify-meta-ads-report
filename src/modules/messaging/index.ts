import { z } from 'zod';
import type { Ad } from '../../data/types.js';
import { ANGLE_CODES, OFFER_CODES, OfferCodeSchema } from '../../data/types.js';
import { AD_ROW_COLUMNS, adRow, AdRowSchema, adSelection, AdSelectionSchema } from '../ad-row.js';
import {
    AdvertisersParamSchema,
    AggregateRowSchema,
    NoteSchema,
    TopKParamSchema,
    advertiserOrder,
    byAdvertisers,
    countBy,
    mergeRepeats,
    mode,
    repeatsNote,
    share,
    untrusted,
} from '../shared.js';
import { defineModule, type ModuleResult, type Note } from '../types.js';

/** Offers, message angles, calls to action and landing domains (spec 001 FR-015). */

export const MessagingParamsSchema = z.strictObject({
    advertisers: AdvertisersParamSchema,
    offer: OfferCodeSchema.optional().describe('Show example ads with this offer only'),
    topK: TopKParamSchema,
});
export type MessagingParams = z.infer<typeof MessagingParamsSchema>;

const CountRowSchema = z.strictObject({
    ads: z.number().int(),
    share: z.number(),
    advertisers: z.number().int(),
});
const ByAdvertiserSchema = z.strictObject({
    advertiser: z.string(),
    ads: z.number().int(),
    offerShare: z.number(),
    topOffer: z.string().nullable(),
    topAngle: z.string().nullable(),
    topCta: z.string().nullable(),
    topDomain: z.string().nullable(),
});

export const MESSAGING_METRICS = [
    'adsWithText',
    'adsWithOffer',
    'offerShare',
    'discountShare',
    'priceShownShare',
    'urgencyShare',
    'socialProofShare',
    'ctaCount',
    'domainCount',
] as const;

const ResultSchema = z.strictObject({
    tables: z.strictObject({
        offers: z.array(CountRowSchema.extend({ offer: z.string() })),
        angles: z.array(CountRowSchema.extend({ angle: z.string() })),
        ctas: z.array(CountRowSchema.extend({ cta: z.string() })),
        domains: z.array(CountRowSchema.extend({ domain: z.string() })),
        byAdvertiser: z.array(ByAdvertiserSchema),
        examples: z.array(AdRowSchema),
    }),
    selection: z.array(AdSelectionSchema),
    aggregates: z.strictObject({ offerCounts: z.array(AggregateRowSchema), ctaCounts: z.array(AggregateRowSchema) }),
    metrics: z.strictObject(Object.fromEntries(MESSAGING_METRICS.map((m) => [m, z.number()]))),
    notes: z.array(NoteSchema),
});

/** Ads, share and advertisers per value, most ads first (ties: value). */
function tally(ads: readonly Ad[], values: (a: Ad) => readonly string[]) {
    const byValue = new Map<string, Ad[]>();
    for (const a of ads) {
        for (const v of new Set(values(a))) byValue.set(v, [...(byValue.get(v) ?? []), a]);
    }
    return [...byValue]
        .map(([value, list]) => ({
            value,
            ads: list.length,
            share: share(list.length, ads.length),
            advertisers: new Set(list.map((a) => a.advertiserId)).size,
        }))
        .sort((a, b) => b.ads - a.ads || a.value.localeCompare(b.value));
}

const one = (v: string | null) => (v === null ? [] : [v]);

export function runMessaging(all: readonly Ad[], params: MessagingParams): ModuleResult {
    const scoped = byAdvertisers(all, params.advertisers);
    const withText = scoped.filter((a) => a.text !== null || a.title !== null);
    const notes: Note[] = [];
    if (params.advertisers.length > 0 && scoped.length === 0) {
        notes.push({ code: 'no-matching-advertiser', message: 'No ad belongs to the requested advertisers.' });
    }
    const withoutText = scoped.length - withText.length;
    if (withoutText > 0) {
        notes.push({
            code: 'ads-without-text',
            message: `${withoutText} ads have no readable text and are left out of the message analysis.`,
            values: { count: withoutText },
        });
    }
    const withOffer = withText.filter((a) => a.offers.length > 0);
    if (withText.length > 0) {
        notes.push({
            code: 'keyword-detection',
            message:
                'Offers and angles are recognized from words in the ad text, not from the images or videos: some may be missed.',
        });
    }
    // Examples: the longest-running ads with the asked offer, or with any offer (all ads when none has one).
    const pool = params.offer
        ? withText.filter((a) => a.offers.includes(params.offer!))
        : withOffer.length > 0
          ? withOffer
          : withText;
    if (params.offer && withText.length > 0 && pool.length === 0) {
        notes.push({ code: 'offer-not-found', message: 'No ad uses the requested offer.' });
    }
    const { ads: examples, repeats } = mergeRepeats(
        [...pool].sort((a, b) => b.daysRunning - a.daysRunning || a.id.localeCompare(b.id)),
    );
    notes.push(...repeatsNote(repeats));

    const offers = tally(withText, (a) => a.offers).map(({ value, ...r }) => ({ offer: value, ...r }));
    const angles = tally(withText, (a) => a.angles).map(({ value, ...r }) => ({ angle: value, ...r }));
    const ctas = tally(scoped, (a) => one(a.cta)).map(({ value, ...r }) => ({ cta: value, ...r }));
    const domains = tally(scoped, (a) => one(a.landingDomain)).map(({ value, ...r }) => ({ domain: value, ...r }));
    const shareWith = (test: (a: Ad) => boolean) => share(withText.filter(test).length, withText.length);

    return {
        tables: {
            offers,
            angles,
            ctas,
            domains,
            byAdvertiser: advertiserOrder(scoped).map((g) => ({
                advertiser: g.name,
                ads: g.ads.length,
                offerShare: share(
                    g.ads.filter((a) => a.offers.length > 0).length,
                    g.ads.filter((a) => a.text !== null || a.title !== null).length,
                ),
                topOffer: mode(g.ads.flatMap((a) => a.offers)),
                topAngle: mode(g.ads.flatMap((a) => a.angles)),
                topCta: mode(g.ads.map((a) => a.cta)),
                topDomain: mode(g.ads.map((a) => a.landingDomain)),
            })),
            examples: examples.map((a, i) => adRow(a, i + 1)),
        },
        selection: examples.slice(0, params.topK).map((a, i) => adSelection(a, i + 1)),
        aggregates: {
            offerCounts: countBy(withText.flatMap((a) => a.offers)),
            ctaCounts: countBy(
                scoped.flatMap((a) => one(a.cta)),
                untrusted,
            ),
        },
        metrics: {
            adsWithText: withText.length,
            adsWithOffer: withOffer.length,
            offerShare: share(withOffer.length, withText.length),
            discountShare: shareWith((a) => a.offers.includes('percentDiscount')),
            priceShownShare: shareWith((a) => a.offers.includes('priceShown')),
            urgencyShare: shareWith((a) => a.angles.includes('urgency')),
            socialProofShare: shareWith((a) => a.angles.includes('socialProof')),
            ctaCount: ctas.length,
            domainCount: domains.length,
        },
        notes,
    };
}

const COUNT_COLUMNS = [
    { name: 'ads', description: 'Ads', format: 'count' },
    { name: 'share', description: 'Share 0-1 of ads', format: 'percent' },
    { name: 'advertisers', description: 'Advertisers using it', format: 'count' },
] as const;

export const messagingModule = defineModule<MessagingParams>({
    id: 'messaging',
    title: 'Offers and messages',
    description:
        `What the ads say. Offers: ${OFFER_CODES.join(', ')}. Angles: ${ANGLE_CODES.join(', ')}. ` +
        'Calls to action, landing domains, main message per advertiser, example ads.',
    questions: [
        'Which offers and discounts do competitors promote?',
        'What do their ads say?',
        'Which calls to action and landing pages do they use?',
    ],
    requires: ['text'],
    paramsSchema: MessagingParamsSchema,
    tables: [
        {
            name: 'offers',
            description: 'Offers found in the texts, most used first',
            columns: [{ name: 'offer', description: 'Offer code' }, ...COUNT_COLUMNS],
            summaryColumns: ['offer', 'ads', 'share', 'advertisers'],
            emptyByDesign: true,
        },
        {
            name: 'angles',
            description: 'Message angles, most used first',
            columns: [{ name: 'angle', description: 'Angle code' }, ...COUNT_COLUMNS],
            emptyByDesign: true,
        },
        {
            name: 'ctas',
            description: 'Calls to action, most used first',
            columns: [{ name: 'cta', description: 'Call to action' }, ...COUNT_COLUMNS],
            emptyByDesign: true,
        },
        {
            name: 'domains',
            description: 'Landing domains, most used first',
            columns: [{ name: 'domain', description: 'Landing domain' }, ...COUNT_COLUMNS],
            emptyByDesign: true,
        },
        {
            name: 'byAdvertiser',
            description: 'Main message per advertiser',
            columns: [
                { name: 'advertiser', description: 'Page name' },
                { name: 'ads', description: 'Ads', format: 'count' },
                { name: 'offerShare', description: 'Share 0-1 of ads with an offer', format: 'percent' },
                { name: 'topOffer', description: 'Most used offer code' },
                { name: 'topAngle', description: 'Most used angle code' },
                { name: 'topCta', description: 'Most used call to action' },
                { name: 'topDomain', description: 'Main landing domain' },
            ],
        },
        {
            name: 'examples',
            description: 'Example ads with offers, longest running first',
            columns: AD_ROW_COLUMNS,
            emptyByDesign: true,
        },
    ],
    aggregates: ['offerCounts', 'ctaCounts'],
    metrics: [
        { name: 'adsWithText', description: 'Ads with a readable text', format: 'count' },
        { name: 'adsWithOffer', description: 'Ads with an offer', format: 'count' },
        { name: 'offerShare', description: 'Share 0-1 of ads with an offer', format: 'percent' },
        { name: 'discountShare', description: 'Share 0-1 with a percent discount', format: 'percent' },
        { name: 'priceShownShare', description: 'Share 0-1 showing a price', format: 'percent' },
        { name: 'urgencyShare', description: 'Share 0-1 with urgency', format: 'percent' },
        { name: 'socialProofShare', description: 'Share 0-1 with social proof', format: 'percent' },
        { name: 'ctaCount', description: 'Different calls to action', format: 'count' },
        { name: 'domainCount', description: 'Different landing domains', format: 'count' },
    ],
    headline: [
        { metric: 'offerShare', label: 'Ads with an offer' },
        { metric: 'discountShare', label: 'With a discount' },
        { metric: 'priceShownShare', label: 'Showing a price' },
        { metric: 'domainCount', label: 'Landing domains' },
    ],
    resultSchema: ResultSchema as unknown as z.ZodType<ModuleResult>,
    run: runMessaging,
});
