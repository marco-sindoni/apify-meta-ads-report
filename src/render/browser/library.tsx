import type { ComponentRenderer, ComponentRenderProps } from '@openuidev/react-lang';
import { Boundary } from './Boundary.js';
import { useReport } from './context.js';
import { buildReportLibrary, type ReportComponentName } from '../components-spec.js';
import { BarChart, HorizontalBarChart, PieChart } from './components/charts.js';
import { Callout, Card, CardHeader, Nothing, Separator, Stack, Tabs, TextContent } from './components/layout.js';
import { PlaceMap } from './components/PlaceMap.js';
import { Table } from './components/Table.js';
import { WeekGrid } from './components/WeekGrid.js';
import { ZoneMap } from './components/ZoneMap.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const components: Record<ReportComponentName, ComponentRenderer<any>> = {
    Stack,
    Card,
    CardHeader,
    TextContent,
    Callout,
    Separator,
    Table,
    Col: Nothing,
    BarChart,
    HorizontalBarChart,
    Series: Nothing,
    PieChart,
    Tabs,
    TabItem: Nothing,
    PlaceMap,
    ZoneMap,
    WeekGrid,
};

/** Each visible component in its own boundary, so a failure shows the fixed text (FR-010). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function guarded(Impl: ComponentRenderer<any>): ComponentRenderer<any> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const Guarded = (props: ComponentRenderProps<any>) => {
        const { texts } = useReport();
        return (
            <Boundary fallback={texts['section.unavailable']}>
                <Impl {...props} />
            </Boundary>
        );
    };
    return Guarded;
}

const visible = Object.fromEntries(
    Object.entries(components).map(([name, impl]) => [name, impl === Nothing ? impl : guarded(impl)]),
) as typeof components;

/** The page library: the composer library plus the render-only Col.format (research R6). */
export const reportLibrary = buildReportLibrary(visible, true);
