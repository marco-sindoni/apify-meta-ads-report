import type { AcceptedResult } from '../../src/data/types.js';
import { curious } from '../modules/helpers.js';

/** Scraped strings that try to break out of the page (US3). */
export const HOSTILE = {
    img: '<img src=x onerror="alert(1)">',
    script: '</script><script>alert(2)</script>',
    comment: '<!-- open comment',
    separator: 'line\u2028break',
    placeholder: '{{longevity.metrics.activeAds}} braces',
    cta: '<b onmouseover="alert(3)">Buy</b>',
    jsUrl: 'javascript:alert(4)',
    dataUrl: 'data:text/html,<script>alert(5)</script>',
    okUrl: 'http://ok.example/',
} as const;

export const HOSTILE_NAMES = [HOSTILE.img, HOSTILE.script, HOSTILE.comment, HOSTILE.separator, HOSTILE.placeholder];

/** Real ads with hostile page names, texts, calls to action and links on the longest-running ones. */
export function hostileData(): AcceptedResult {
    const data = curious();
    const urls = [HOSTILE.jsUrl, HOSTILE.dataUrl, HOSTILE.okUrl, HOSTILE.jsUrl, HOSTILE.okUrl];
    const ads = data.ads.map((a, i) => {
        const name = HOSTILE_NAMES[i];
        if (name === undefined) return a;
        return {
            ...a,
            advertiserId: `hostile-${i}`,
            advertiserName: name,
            text: name,
            cta: HOSTILE.cta,
            libraryUrl: urls[i]!,
            active: true,
            daysRunning: 5000 - i,
        };
    });
    return { ...data, ads };
}

/** Generated text with markdown that tries images, raw HTML and unsafe links. */
export const HOSTILE_LAYOUT = `root = Stack([head, md, card, chart])
head = CardHeader("Hostile <i>header</i>")
md = TextContent("**Bold** and *italic*. ![img](http://evil.example/x.png) <script>alert(x)</script> [bad](javascript:alert(y)) [good](https://good.example/path)")
ads = Query("get_report_data", {key: "longevity.ads"}, [])
p = Query("get_report_data", {key: "longevity.byAdvertiser"}, [])
card = Card([Table([Col("Advertiser", ads.advertiser), Col("Text", ads.text), Col("Call", ads.cta), Col("Link", ads.libraryUrl)])])
chart = Card([HorizontalBarChart(p.advertiser, [Series("Ads", p.activeAds)])])`;
