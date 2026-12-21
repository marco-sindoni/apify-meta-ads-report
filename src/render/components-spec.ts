/**
 * The report component library (spec 005, research R1, R6): names, positional props and descriptions.
 * The 14 components of the spec 004 library keep the same schema (MIT-licensed OpenUI schemas, reproduced);
 * `PlaceMap` is ours. No React here: the page passes its components, the generator passes placeholders.
 */
import { createLibrary, defineComponent } from '@openuidev/lang-core';
import { z } from 'zod';
import { NUMBER_FORMATS } from '../modules/types.js';

export const REPORT_COMPONENTS = [
    'Stack',
    'Card',
    'CardHeader',
    'TextContent',
    'Callout',
    'Separator',
    'Table',
    'Col',
    'BarChart',
    'HorizontalBarChart',
    'Series',
    'PieChart',
    'Tabs',
    'TabItem',
    'PlaceMap',
    'ZoneMap',
    'WeekGrid',
] as const;
export type ReportComponentName = (typeof REPORT_COMPONENTS)[number];

/** Rows shown highlighted on the map: tables are in priority order (contracts/render.md). */
export const MAP_HIGHLIGHTED_ROWS = 10;

/** ZoneMap palette, light to dark: 5 equal-interval classes (spec 007, research R7). */
export const ZONE_COLORS: readonly string[] = ['#dbeafe', '#93c5fd', '#60a5fa', '#2563eb', '#1e3a8a'];

const FlexProps = {
    direction: z.enum(['row', 'column']).optional(),
    gap: z.enum(['none', 'xs', 's', 'm', 'l', 'xl', '2xl']).optional(),
    align: z.enum(['start', 'center', 'end', 'stretch', 'baseline']).optional(),
    justify: z.enum(['start', 'center', 'end', 'between', 'around', 'evenly']).optional(),
    wrap: z.boolean().optional(),
};

const GROUPS = [
    {
        name: 'Layout',
        components: ['Stack', 'Tabs', 'TabItem', 'Separator'],
        notes: [
            '- For grid-like layouts, use Stack with direction "row" and wrap set to true.',
            '- Use nested Stacks when you need explicit rows/sections.',
            '- Use Tabs for alternative views of the same data (chart and table, two runs).',
        ],
    },
    {
        name: 'Content',
        components: ['Card', 'CardHeader', 'TextContent', 'Callout'],
        notes: [
            '- Use Cards to group related KPIs or sections. Stack with direction "row" for side-by-side layouts.',
            '- KPI card: Card([TextContent("Label", "small"), TextContent("{{run.metrics.name}}", "large-heavy")], "sunk")',
        ],
    },
    {
        name: 'Tables',
        components: ['Table', 'Col'],
        notes: [
            '- Table is COLUMN-oriented: Table([Col("Name", data.name), Col("Reviews", data.reviewsCount, "number")]). Use array pluck: data.fieldName, with fields listed for the key.',
            '- Tables are paginated and sortable by the reader; numbers are formatted automatically.',
        ],
    },
    {
        name: 'Charts',
        components: ['BarChart', 'HorizontalBarChart', 'Series', 'PieChart', 'WeekGrid'],
        notes: [
            '- WeekGrid(data, "column") colors the hours of the week by a numeric column of a table with day and hour: WeekGrid(week, "offerShare", "Open places by hour").',
            '- Charts accept column arrays: HorizontalBarChart(agg.label, [Series("Places", agg.count)]).',
            '- Long category lists are cut to the largest values plus "Other" automatically.',
            '- Use Cards to wrap charts with CardHeader for titled sections.',
        ],
    },
    {
        name: 'Maps',
        components: ['PlaceMap', 'ZoneMap'],
        notes: [
            '- PlaceMap(data) takes a whole table Query of places (rows with lat and lng): PlaceMap(leads, "Where the leads are"). Tables of zones are never drawn with PlaceMap.',
            '- ZoneMap(data, "column") colors square zones by a numeric column of a table with south, west, north, east: ZoneMap(zones, "score", "Underserved zones").',
        ],
    },
];

/**
 * Builds the library with the given component implementations. `withColFormat` adds the render-only
 * `Col.format` prop (research R3, R6); the composer schema never has it.
 */
export function buildReportLibrary<C>(impl: Record<ReportComponentName, C>, withColFormat: boolean) {
    const def = <T extends z.ZodObject>(name: ReportComponentName, props: T, description: string) =>
        defineComponent({ name, props, description, component: impl[name] });

    const TextContent = def(
        'TextContent',
        z.object({
            text: z.string(),
            size: z.enum(['small', 'default', 'large', 'small-heavy', 'large-heavy']).optional(),
        }),
        'Text block. Supports markdown. Optional size: "small" | "default" | "large" | "small-heavy" | "large-heavy".',
    );
    const CardHeader = def(
        'CardHeader',
        z.object({ title: z.string().optional(), subtitle: z.string().optional() }),
        'Header with optional title and subtitle',
    );
    const Callout = def(
        'Callout',
        z.object({
            variant: z.enum(['info', 'warning', 'error', 'success', 'neutral']),
            title: z.string(),
            description: z.string(),
            visible: z.boolean().optional(),
        }),
        'Callout banner. Optional visible is a reactive $boolean — auto-dismisses after 3s by setting $visible to false.',
    );
    const Separator = def(
        'Separator',
        z.object({
            orientation: z.enum(['horizontal', 'vertical']).optional(),
            decorative: z.boolean().optional(),
        }),
        'Visual divider between content sections',
    );
    const Series = def(
        'Series',
        z.object({ category: z.string(), values: z.array(z.number().nullable()) }),
        'One data series; use null for a missing value',
    );
    const HorizontalBarChart = def(
        'HorizontalBarChart',
        z.object({
            labels: z.array(z.string()),
            series: z.array(Series.ref),
            variant: z.enum(['grouped', 'stacked']).optional(),
            xLabel: z.string().optional(),
            yLabel: z.string().optional(),
        }),
        'Horizontal bars; prefer when category labels are long or for ranked lists',
    );
    const PieChart = def(
        'PieChart',
        z.object({
            labels: z.array(z.string()),
            values: z.array(z.number()),
            variant: z.enum(['pie', 'donut']).optional(),
            appearance: z.enum(['circular', 'semiCircular']).optional(),
        }),
        'Circular slices; use plucked arrays: PieChart(data.categories, data.values)',
    );
    const BarChart = def(
        'BarChart',
        z.object({
            labels: z.array(z.string()),
            series: z.array(Series.ref),
            variant: z.enum(['grouped', 'stacked']).optional(),
            xLabel: z.string().optional(),
            yLabel: z.string().optional(),
            height: z.number().optional(),
        }),
        'Vertical bars; use for comparing values across categories with one or more series',
    );
    const colProps = {
        label: z.string(),
        data: z.any(),
        type: z.enum(['string', 'number', 'action']).optional(),
    };
    const Col = def(
        'Col',
        withColFormat ? z.object({ ...colProps, format: z.enum(NUMBER_FORMATS).optional() }) : z.object(colProps),
        'Column definition — holds label + data array',
    );
    const Table = def(
        'Table',
        z.object({ columns: z.array(Col.ref) }),
        'Data table — column-oriented. Each Col holds its own data array.',
    );
    const PlaceMap = def(
        'PlaceMap',
        z.object({ rows: z.any(), caption: z.string().optional() }),
        'Map of places positioned by latitude/longitude, with street background when available. Pass a whole table Query (rows with lat, lng, name). The first rows are highlighted.',
    );
    const zoneProps = {
        rows: z.any(),
        value: z.string(),
        caption: z.string().optional(),
    };
    const ZoneMap = def(
        'ZoneMap',
        withColFormat ? z.object({ ...zoneProps, format: z.enum(NUMBER_FORMATS).optional() }) : z.object(zoneProps),
        'Map of square zones colored by a numeric column (value = column name), with legend. Pass a whole table Query with south, west, north, east, label.',
    );
    const WeekGrid = def(
        'WeekGrid',
        withColFormat ? z.object({ ...zoneProps, format: z.enum(NUMBER_FORMATS).optional() }) : z.object(zoneProps),
        'Grid of the 7 days by 24 hours colored by a numeric column (value = column name), uncovered hours outlined. Pass a whole table Query with day and hour.',
    );
    const content = [
        TextContent,
        CardHeader,
        Callout,
        Separator,
        HorizontalBarChart,
        PieChart,
        BarChart,
        Table,
        WeekGrid,
    ];
    const TabItem = def(
        'TabItem',
        z.object({
            value: z.string(),
            trigger: z.string(),
            content: z.array(z.union([...content.map((c) => c.ref), PlaceMap.ref, ZoneMap.ref])),
        }),
        'value is unique id, trigger is tab label, content is array of components',
    );
    const Tabs = def('Tabs', z.object({ items: z.array(TabItem.ref) }), 'Tabbed container');
    const Stack = def(
        'Stack',
        z.object({ children: z.array(z.any()), ...FlexProps }),
        'Flex container. direction: "row"|"column" (default "column"). gap: "none"|"xs"|"s"|"m"|"l"|"xl"|"2xl" (default "m"). align: "start"|"center"|"end"|"stretch"|"baseline". justify: "start"|"center"|"end"|"between"|"around"|"evenly".',
    );
    const Card = def(
        'Card',
        z.object({
            children: z.array(z.union([...content.map((c) => c.ref), Tabs.ref, Stack.ref, PlaceMap.ref, ZoneMap.ref])),
            variant: z.enum(['card', 'sunk', 'clear']).optional(),
            ...FlexProps,
        }),
        'Styled container. variant: "card" (default, elevated) | "sunk" (recessed) | "clear" (transparent). Always full width. Accepts all Stack flex params (default: direction "column"). Cards flex to share space in row/wrap layouts.',
    );

    return createLibrary({
        root: 'Stack',
        componentGroups: GROUPS,
        components: [
            Stack,
            Card,
            CardHeader,
            TextContent,
            Callout,
            Separator,
            Table,
            Col,
            BarChart,
            HorizontalBarChart,
            Series,
            PieChart,
            Tabs,
            TabItem,
            PlaceMap,
            ZoneMap,
            WeekGrid,
        ],
    });
}
