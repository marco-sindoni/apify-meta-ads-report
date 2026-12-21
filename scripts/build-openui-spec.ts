/**
 * Regenerates src/compose/openui/library.json from the report component library (spec 005, research R6):
 * the JSON schema of the reduced component library, its root and the component prompt for the LLM.
 * The actor only needs @openuidev/lang-core at runtime; React stays a dev dependency.
 *
 *   npx tsx scripts/build-openui-spec.ts          # writes the file
 *   npx tsx scripts/build-openui-spec.ts --print  # prints it (used by the test)
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildReportLibrary, REPORT_COMPONENTS } from '../src/render/components-spec.js';

process.env.DO_NOT_TRACK = '1';
process.env.OPENUI_TELEMETRY_DISABLED = '1';

/** Components the composer may use (research R6 of spec 004, extended by spec 005). */
export const ALLOWED_COMPONENTS = REPORT_COMPONENTS;

export const DATA_TOOL_SPEC = {
    name: 'get_report_data',
    description:
        'Returns precomputed report data by key. Keys are listed in the request (tables, aggregates, metrics, params).',
    inputSchema: { type: 'object', properties: { key: { type: 'string' } }, required: ['key'] },
    outputSchema: {
        description:
            'A table (array of rows), an aggregate (array of {key, label, count}), an object of metrics or params, or a single number.',
    },
};

/** Short complete example of a report layout, in place of lang-core's example with @Count and Mutation (spec 012). */
export const LAYOUT_EXAMPLE = `root = Stack([head, kpis, chartCard, tableCard])
head = CardHeader("Longest-running ads", "Ads competitors keep paying for")
kpis = Stack([kpiA, kpiB], "row", "m", "stretch", "start", true)
kpiA = Card([TextContent("Running ads", "small"), TextContent("{{longevity.metrics.activeAds}}", "large-heavy")], "sunk")
kpiB = Card([TextContent("Longest run, days", "small"), TextContent("{{longevity.metrics.longestDays}}", "large-heavy")], "sunk")
ads = Query("get_report_data", {key: "longevity.ads"}, [])
byPage = Query("get_report_data", {key: "longevity.byAdvertiser"}, [])
chartCard = Card([CardHeader("Running ads by advertiser"), HorizontalBarChart(byPage.advertiser, [Series("Running ads", byPage.activeAds)])])
tableCard = Card([CardHeader("The ads"), Table([Col("Advertiser", ads.advertiser), Col("Days", ads.daysRunning, "number"), Col("Text", ads.text), Col("Link", ads.libraryUrl)])])`;

/** Removes the lines of a section that match, and renumbers its "1. " list. */
function dropLines(section: string, drop: (line: string) => boolean): string {
    let n = 0;
    return section
        .split('\n')
        .filter((line) => !drop(line))
        .map((line) => (/^\d+\. /.test(line) ? line.replace(/^\d+\./, `${++n}.`) : line))
        .join('\n');
}

/**
 * lang-core's prompt with the parts that contradict the report rules taken out (spec 012, research R1): operators,
 * conditions, index access, string concatenation, refresh, Mutation, @functions, $variables, mock data. The library
 * options cannot remove them. Throws if an expected part is missing, so a new lang-core version is noticed.
 */
export function cleanPrompt(prompt: string): string {
    const sections = prompt.split('\n## ');
    const find = (title: string) => {
        const i = sections.findIndex((s) => s.startsWith(title));
        if (i < 0) throw new Error(`OpenUI prompt: section "${title}" not found`);
        return i;
    };
    const replace = (title: string, update: (s: string) => string) => {
        const i = find(title);
        const before = sections[i]!;
        const after = update(before);
        if (after === before) throw new Error(`OpenUI prompt: nothing changed in "${title}"`);
        sections[i] = after;
    };
    const remove = (title: string) => sections.splice(find(title), 1);

    replace('Syntax Rules', (s) =>
        dropLines(s, (l) =>
            /^\d+\. (String concatenation|Index access|Arithmetic|Comparison|Logical|Ternary|Parentheses)/.test(l),
        ),
    );
    replace('Query', () =>
        [
            'Query — Report Data',
            '',
            '```',
            'ads = Query("get_report_data", {key: "longevity.ads"}, [])',
            '```',
            '',
            '- First arg: always "get_report_data". Second arg: exactly {key: "<data key>"} with a key listed in the request.',
            '- Third arg: [] for tables and aggregates, {} for metrics and params. Never data values. No fourth arg.',
            '- Use dot access on results: ads.text reads the text of every row (array pluck).',
            '- Query results use regular identifiers: `ads = Query(...)`.',
            '',
        ].join('\n'),
    );
    remove('Mutation');
    remove('Data Workflow');
    replace('Available Tools', (s) =>
        s
            .replace(/^Use these with Query\(\).*$/m, 'Use this tool only through Query().')
            .replace(
                /^- get_report_data: `null`$/m,
                '- get_report_data: `[]` for tables and aggregates, `{}` for metrics and params',
            )
            .replace(/^CRITICAL: .*$/m, 'CRITICAL: Use ONLY this tool. Never invent tools, keys or data values.'),
    );
    replace('Hoisting', (s) => dropLines(s, (l) => /\$variable/.test(l)));
    replace('Component Signatures', (s) =>
        s.replace(
            ' Optional visible is a reactive $boolean — auto-dismisses after 3s by setting $visible to false.',
            ' Leave visible out.',
        ),
    );
    return sections.join('\n## ');
}

export async function buildOpenUiSpec(): Promise<string> {
    // Composer view of the library: no React components, no render-only Col.format (spec 005, research R6).
    const placeholders = Object.fromEntries(REPORT_COMPONENTS.map((name) => [name, null])) as Record<
        (typeof REPORT_COMPONENTS)[number],
        null
    >;
    const library = buildReportLibrary(placeholders, false);
    const spec = {
        components: [...ALLOWED_COMPONENTS],
        root: library.root,
        schema: library.toJSONSchema(),
        prompt: cleanPrompt(
            library.prompt({
                tools: [DATA_TOOL_SPEC],
                bindings: false,
                builtinFunctions: false,
                toolExamples: [LAYOUT_EXAMPLE],
            }),
        ),
    };
    return JSON.stringify(spec, null, 2) + '\n';
}

const OUTPUT = fileURLToPath(new URL('../src/compose/openui/library.json', import.meta.url));

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
    const json = await buildOpenUiSpec();
    if (process.argv.includes('--print')) process.stdout.write(json);
    else {
        writeFileSync(OUTPUT, json);
        console.log(`Wrote ${OUTPUT} (${json.length} chars)`);
    }
}
