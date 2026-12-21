# Meta Ads Competitor Report: Facebook & Instagram Ad Analysis

See what your competitors are advertising on Facebook and Instagram. Give their page URLs or a keyword, ask a question in plain English or Italian, and get an **interactive report** built from the public Meta Ad Library: who advertises, which ads keep running, which offers and messages they use, and who sees them. Every number is computed by code from the data; AI only picks the analyses and writes the layout and the text.

## What you get

<!-- examples:start -->

Example reports built from real Meta Ad Library data (open in your browser, no sign-in):

- [Compare these activewear brands: who keeps ads running the longest, and which offers does each one use?](https://api.apify.com/v2/key-value-stores/iT1eO79xDWdmAbuew/records/example-activewear-en.html) (Gymshark, Vuori and lululemon, English)
- [Quali sconti e offerte promuovono i marchi di materassi, e a chi?](https://api.apify.com/v2/key-value-stores/iT1eO79xDWdmAbuew/records/example-materassi-it.html) (keyword search in Italy, Italian: offers and audience)

[![Top of the activewear example report](https://api.apify.com/v2/key-value-stores/iT1eO79xDWdmAbuew/records/example-activewear-en.png)](https://api.apify.com/v2/key-value-stores/iT1eO79xDWdmAbuew/records/example-activewear-en.html)

<!-- examples:end -->

Each run saves:

- **An interactive report** (`report.html`): one self-contained page with tables and charts, readable on phone and desktop, that works offline once opened. Every ad links to its page in the Ad Library.
- **Ad details** (`ads.json`): every analyzed ad with text, dates, format, platforms, offers found and its results in each analysis.
- **A compact summary** in the dataset, for AI agents and automations: key findings, the first rows of each analysis and the links to the report and the details.

## What it analyzes

- **Advertisers side by side**: how many ads each one runs, how many are new, for how long, in which formats and on which platforms.
- **Longest-running ads**: an ad that a company keeps paying for month after month is often one that works. Ranked, with text, offer, call to action and link.
- **Launch calendar**: when each competitor launches ads, by month or week.
- **Offers and messages**: discounts, promo codes, free shipping, trials, installments, prices shown; the angle of the copy (price, quality, urgency, social proof); calls to action and landing sites.
- **Audience in the EU and UK**: people reached by country, age and gender, where Meta publishes them.
- **Any other cut**: filter, group and sort the ads the way your question asks.

## Who it is for

- **E-commerce and brands** checking what rivals promote before planning a campaign.
- **Agencies and media buyers** preparing a pitch or a competitor review for a client.
- **Copywriters and creative teams** looking for messages and offers that last.

## How to use it

1. Write your **question**, for example:
   - "Which ads has Gymshark kept running the longest?"
   - "What discounts are mattress brands advertising in Italy?"
   - "Who launched the most ads in the last month?"
   - "Which video ads offer free shipping?"
2. Choose where the ads come from:
   - **Competitor pages**: 1 to 10 Facebook page URLs. Their Instagram ads are included.
   - **Keyword and country**: every advertiser using that keyword in the Ad Library.
   - **Your own dataset**: the ID of a dataset you already scraped with `curious_coder/facebook-ads-library-scraper` or `apify/facebook-ads-scraper`. Nothing is scraped again.
3. Choose the report language and start the run. Collecting the ads takes from one to a few minutes, the report a few seconds.

Without a question you get a standard report with the most useful analyses for your data.

## Input

| Field                 | What it does                                                                                            |
| --------------------- | ------------------------------------------------------------------------------------------------------- |
| `question`            | What you want to know, up to 500 characters. Optional.                                                  |
| `advertisers`         | 1 to 10 Facebook page URLs, e.g. `["https://www.facebook.com/Gymshark"]`, or Ad Library URLs of a page. |
| `maxAdsPerAdvertiser` | Upper limit of ads for each page (10–200, default 50).                                                  |
| `keyword`             | Text to search in the Ad Library, e.g. `running shoes`. Used when no page is given.                     |
| `country`             | Two-letter country code for the keyword search, or `ALL` (default).                                     |
| `maxAds`              | Upper limit of ads for the keyword search (20–500, default 100).                                        |
| `activeStatus`        | `active` (default): ads running now. `all`: also ads that have ended.                                   |
| `reportLanguage`      | `en` (default) or `it`.                                                                                 |
| `datasetId`           | An existing dataset of a supported Ad Library scraper. When set, pages and keyword are ignored.         |

Your data is checked before any work: a dataset that does not come from a supported scraper is rejected with a clear message and **nothing is charged**.

## Output

Open the report from the **Output** tab of the run. The summary is the only item in the run's dataset; `report.html` and `ads.json` are in the run's key-value store. If your storages are private, the links in the summary are signed so you can share them.

## How much does it cost

You pay per report and per analyzed ad. With a new collection you also pay the [Ad Library scraper](https://apify.com/curious_coder/facebook-ads-library-scraper) for the ads it finds, billed by its developer on your Apify account. The AI used to compose the report is billed on your account by Apify's OpenRouter Actor.

<!-- pricing:start -->

| Ads | Report events | Ad Library scraper (new search only) | AI     | Total, new search | Total, your own dataset |
| --- | ------------- | ------------------------------------ | ------ | ----------------- | ----------------------- |
| 20  | $0.280        | $0.038                               | $0.054 | $0.372            | $0.334                  |
| 100 | $0.600        | $0.098                               | $0.054 | $0.752            | $0.654                  |
| 500 | $2.200        | $0.398                               | $0.054 | $2.652            | $2.254                  |

Prices on the Apify free plan. Paid plans get Store discounts: report $0.14–$0.20, $0.0032–$0.0040 per ad, the scraper costs $0.00075 per ad on every plan and may return, and bill, up to 30 ads more than the limit of each page or keyword (counted once in the table). Scraper price as listed by its developer on 2026-12-21; AI cost is the highest measured on real runs, at the free-plan rate of Apify's OpenRouter Actor (10× its paid-plan rate).
<!-- pricing:end -->

**Maximum cost per run**: if you set one, it covers everything: the scraper run, the report and the AI. When it is not enough for the ads you asked for, the Actor collects fewer ads and the report says so; when it does not cover even 10 ads, the run stops before scraping, without charges, and tells you the minimum to set.

Political ads, duplicates and rows the scraper could not read are never charged by this Actor, and nothing is charged if the report cannot be saved.

## Languages

The report is entirely in **English or Italian**, as you choose in the input: titles, notes, labels and number formats. Ad texts stay in their original language. The summary and `ads.json` are always in English, because programs read them.

## Limits

- The Ad Library shows **which** ads run and since when, **not** how much they cost or sell: a long-running ad is a clue, not proof of results.
- Reach, age and gender exist only for ads shown in the EU or the UK.
- Offers and message angles are found with word lists in English, Italian, Spanish, German and French: ads in other languages, or with the offer only inside the image or video, are not recognized.
- Ads about politics and social issues are left out of every analysis.
- With a limit on the ads, a page with hundreds of ads is analyzed on its most seen ones.
- Private or missing pages are listed in the report as not found.

## Privacy

To improve the service, each run may save one anonymous record in the developer's Apify account:

- **What is saved**: your question and your keyword and country, with e-mail addresses and phone numbers removed and links cut to their domain; how many pages you gave (never which ones); the language of the report; how many ads were requested, read and analyzed, and how many were invalid, political, duplicate or not readable; whether your maximum cost per run reduced the ads; which analyses ran and with which settings; whether the run succeeded or why it stopped; technical codes of the layout and of the notes shown; durations, report size, AI usage and cost, and the events charged; the Actor version.
- **What is never saved**: your Apify account, user or run IDs, your dataset IDs, the pages you gave, the ads found, the report itself or its links.
- **How long**: 6 months, then the records are deleted automatically.
- **Who sees it**: only the developer of this Actor. The records are not sold or shared.

How your data is used during the run:

- The AI receives only a description of the fields, aggregate numbers and the top rows of each analysis, never your whole dataset. Ad texts are treated as data, never as instructions.
- Everything else stays in your run's storages, under your account and its retention.
- The report page loads nothing from the internet: no trackers, no external scripts or fonts.

The report uses only public data of the Meta Ad Library about ads and the pages that run them. This Actor is not affiliated with or endorsed by Meta.

## FAQ

**Do I need a Meta account or an API key?** No. The Ad Library is public, and the Actor runs the scraper for you.

**Are Instagram ads included?** Yes. Give the Facebook page of the advertiser: the Ad Library lists its ads on Facebook, Instagram, Messenger, Threads and Audience Network together.

**Where do I find the page URL?** Open the competitor's page on Facebook and copy the address, or open the page in the Ad Library and copy that address.

**Can an AI agent use it?** Yes: the summary in the dataset is compact, English and data only, with links to the full report and details.

**Can I follow a competitor over time?** Schedule the run in Apify, for example every Monday: each run is a new report on the ads running at that moment.

**Something looks wrong in my report?** Open an issue on this Actor's page with the question you asked.
