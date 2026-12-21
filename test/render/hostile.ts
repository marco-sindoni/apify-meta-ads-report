import type { AcceptedResult } from '../../src/data/types.js';
import { milanoRows } from '../data/helpers.js';
import { accepted } from '../modules/helpers.js';

/** Scraped strings that try to break out of the page (US3). */
export const HOSTILE = {
    img: '<img src=x onerror="alert(1)">',
    script: '</script><script>alert(2)</script>',
    comment: '<!-- open comment',
    separator: 'line\u2028break',
    placeholder: '{{leads.metrics.leadCount}} braces',
    category: '<b onmouseover="alert(3)">Bar</b>',
    jsUrl: 'javascript:alert(4)',
    dataUrl: 'data:text/html,<script>alert(5)</script>',
    okUrl: 'http://ok.example/',
} as const;

export const HOSTILE_NAMES = [HOSTILE.img, HOSTILE.script, HOSTILE.comment, HOSTILE.separator, HOSTILE.placeholder];

/** Milan data with hostile names, categories and websites on places that are surely leads. */
export function hostileData(): AcceptedResult {
    const rows = milanoRows().map((r) => ({ ...r }));
    const websites = [HOSTILE.jsUrl, HOSTILE.dataUrl, HOSTILE.okUrl, HOSTILE.jsUrl, HOSTILE.okUrl];
    HOSTILE_NAMES.forEach((name, i) => {
        const row = rows[i]!;
        row.title = name;
        row.categoryName = i === 0 ? HOSTILE.category : row.categoryName;
        row.categories = i === 0 ? [HOSTILE.category] : row.categories;
        row.website = websites[i];
        // a low rating with many reviews makes it a lead whatever the other fields
        row.totalScore = 3.0;
        row.reviewsCount = 900 + i;
    });
    return accepted(rows);
}

/** Generated text with markdown that tries images, raw HTML and unsafe links (research R5). */
export const HOSTILE_LAYOUT = `root = Stack([head, md, card, cats])
head = CardHeader("Hostile <i>header</i>")
md = TextContent("**Bold** and *italic*. ![img](http://evil.example/x.png) <script>alert(x)</script> [bad](javascript:alert(y)) [good](https://good.example/path)")
leads = Query("get_report_data", {key: "leads.all"}, [])
c = Query("get_report_data", {key: "leads.byCategory"}, [])
card = Card([Table([Col("Name", leads.name), Col("Category", leads.category), Col("Website", leads.website)])])
cats = Card([HorizontalBarChart(c.label, [Series("Leads", c.count)])])`;
