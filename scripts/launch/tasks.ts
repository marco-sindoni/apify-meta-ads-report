/** Public example tasks (spec 002 US3): landing pages apify.com/<user>/<actor>/examples/<name>, in English. */

export interface PublicTask {
    name: string;
    title: string;
    description: string;
    seoTitle: string;
    seoDescription: string;
    input: Record<string, unknown>;
    faq: { question: string; answer: string }[];
}

interface Draft extends Omit<PublicTask, 'faq'> {
    /** How the answers name the task. */
    label: string;
    output: string;
    cost: string;
    change: string;
}

const KEYWORD_COST =
    'analyzes up to 100 ads. On the Apify Free plan a run costs about $0.60 for the report plus about $0.10 to $0.15 for the ad scraper and the AI, billed to your account. Fewer ads cost less.';
const KEYWORD_CHANGE =
    'is a starting point: copy it, then change the keyword, the country or the question, or give competitor pages instead. It also runs through the API or on a schedule.';

const task = ({ label, output, cost, change, ...rest }: Draft): PublicTask => ({
    ...rest,
    faq: [
        { question: 'What does the output contain?', answer: `The ${label} task returns ${output}` },
        { question: 'How much does a run cost?', answer: `The ${label} task ${cost}` },
        { question: 'Can I analyze other brands, keywords or countries?', answer: `Yes. The ${label} task ${change}` },
    ],
});

export const PUBLIC_TASKS: readonly PublicTask[] = [
    task({
        name: 'compare-gymshark-vuori-lululemon-ads',
        label: 'activewear ads comparison',
        title: 'Compare Gymshark, Vuori and lululemon ads',
        description:
            'Put three activewear brands side by side using their public Facebook and Instagram ads: who keeps ads running the longest, which offers each brand repeats and which calls to action it uses, in one interactive report.',
        seoTitle: 'Gymshark vs Vuori vs lululemon: Facebook Ads Compared',
        seoDescription:
            'Compare the Facebook and Instagram ads of Gymshark, Vuori and lululemon: longest-running ads, offers and calls to action in one report.',
        input: {
            question:
                'Compare these activewear brands: who keeps ads running the longest, and which offers does each one use?',
            advertisers: [
                'https://www.facebook.com/Gymshark',
                'https://www.facebook.com/vuoriclothing',
                'https://www.facebook.com/lululemon',
            ],
            maxAdsPerAdvertiser: 30,
        },
        output: 'an interactive HTML report that compares the three brands, a JSON file with every ad analyzed, and a one-row summary with key findings and links.',
        cost: 'analyzes up to 90 ads. On the Apify Free plan a run costs about $0.56 for the report plus about $0.15 to $0.20 for the ad scraper and the AI, billed to your account.',
        change: 'is a starting point: copy it and replace the Facebook page URLs with up to 10 competitors of yours. It also runs through the API or on a schedule.',
    }),
    task({
        name: 'find-longest-running-skincare-ads-us',
        label: 'longest-running skincare ads',
        title: 'Find the longest-running skincare ads in the US',
        description:
            'An ad a brand keeps paying for month after month is often one that works. This task searches the Meta Ad Library for skincare ads shown in the United States and ranks them by days running, with text, offer and link.',
        seoTitle: 'Longest-Running Skincare Facebook Ads in the US',
        seoDescription:
            'Find skincare ads that keep running on Facebook and Instagram in the US, ranked by days active, with ad text, offer and Ad Library link.',
        input: {
            question: 'Which skincare ads have been running the longest, and what do they offer?',
            keyword: 'skincare',
            country: 'US',
            maxAds: 100,
        },
        output: 'an interactive HTML report with the ads ranked by days running and the offers they make, a JSON file with every ad, and a one-row summary with links.',
        cost: KEYWORD_COST,
        change: KEYWORD_CHANGE,
    }),
    task({
        name: 'track-mattress-brand-discounts-uk',
        label: 'UK mattress discounts',
        title: 'Track mattress brand discounts on Facebook in the UK',
        description:
            'See which discounts, free trials, delivery offers and payment plans mattress brands promote on Facebook and Instagram in the United Kingdom, and which brand relies on which offer.',
        seoTitle: 'UK Mattress Brand Discounts in Facebook Ads',
        seoDescription:
            'See the discounts, free trials and delivery offers mattress brands advertise on Facebook and Instagram in the UK, brand by brand.',
        input: {
            question: 'What discounts and offers are mattress brands promoting, and which brand uses which offer?',
            keyword: 'mattress',
            country: 'GB',
            maxAds: 100,
        },
        output: 'an interactive HTML report with the offers found and the main offer of each brand, a JSON file with every ad, and a one-row summary with links.',
        cost: KEYWORD_COST,
        change: KEYWORD_CHANGE,
    }),
    task({
        name: 'analyze-meal-kit-ads-us',
        label: 'meal kit ads analysis',
        title: 'Analyze meal kit ads on Facebook and Instagram',
        description:
            'A complete overview of meal kit advertising in the United States: who advertises, how long the ads run, when new ones are launched, and which promo codes, free meals and messages they use.',
        seoTitle: 'Meal Kit Facebook Ads: Who Advertises and What They Offer',
        seoDescription:
            'Overview of meal kit ads on Facebook and Instagram in the US: advertisers, launch dates, longest-running ads, promo codes and messages.',
        input: {
            question:
                'Give me a complete overview of meal kit ads: who advertises, how long ads run, when they are launched and what they offer.',
            keyword: 'meal kit',
            country: 'US',
            maxAds: 100,
        },
        output: 'an interactive HTML report on advertisers, ad duration, launch dates and offers, a JSON file with every ad, and a one-row summary with links.',
        cost: KEYWORD_COST,
        change: KEYWORD_CHANGE,
    }),
    task({
        name: 'study-online-course-ad-copy',
        label: 'online course ad copy',
        title: 'Study the ad copy that sells online courses',
        description:
            'For copywriters and course creators: which messages online course ads lean on (price, quality, urgency, social proof), which offers they pair them with and which calls to action they choose in the United States.',
        seoTitle: 'Online Course Facebook Ads: Messages, Offers and CTAs',
        seoDescription:
            'See which messages, offers and calls to action online course ads use on Facebook and Instagram in the US, with real ad texts and links.',
        input: {
            question: 'Which messages, offers and calls to action do online course ads use?',
            keyword: 'online course',
            country: 'US',
            maxAds: 100,
        },
        output: 'an interactive HTML report on message angles, offers and calls to action, a JSON file with every ad text, and a one-row summary with links.',
        cost: KEYWORD_COST,
        change: KEYWORD_CHANGE,
    }),
    task({
        name: 'find-dental-clinics-advertising-implants',
        label: 'dental implant advertisers',
        title: 'Find dental clinics advertising implants on Facebook',
        description:
            'For agencies that sell to dentists: a list of the clinics and brands paying for dental implant ads in the United States, how many ads each one runs, for how long, and the offers they promote.',
        seoTitle: 'Dental Clinics Running Implant Ads on Facebook',
        seoDescription:
            'List the clinics advertising dental implants on Facebook and Instagram in the US, with number of ads, days running and offers promoted.',
        input: {
            question: 'Which dental clinics run the most implant ads, for how long, and what do they offer?',
            keyword: 'dental implants',
            country: 'US',
            maxAds: 100,
        },
        output: 'an interactive HTML report with the advertisers, their number of ads, days running and offers, a JSON file with every ad, and a one-row summary with links.',
        cost: KEYWORD_COST,
        change: KEYWORD_CHANGE,
    }),
    task({
        name: 'see-who-running-shoe-ads-reach-germany',
        label: 'running shoe ad audience',
        title: 'See who running shoe ads reach in Germany',
        description:
            'Meta publishes the reach of ads shown in the EU. This task collects running shoe ads shown in Germany and reports the people reached by age, gender and country for each advertiser.',
        seoTitle: 'Running Shoe Facebook Ads in Germany: Age and Gender Reach',
        seoDescription:
            'See the age, gender and countries reached by running shoe ads on Facebook and Instagram in Germany, advertiser by advertiser.',
        input: {
            question:
                'Who do these running shoe ads reach by age, gender and country, and how do the advertisers differ?',
            keyword: 'laufschuhe',
            country: 'DE',
            maxAds: 100,
        },
        output: 'an interactive HTML report with the reach by age, gender, country and advertiser, a JSON file with every ad, and a one-row summary with links.',
        cost: KEYWORD_COST,
        change: KEYWORD_CHANGE,
    }),
];
