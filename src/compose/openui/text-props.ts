/**
 * String props of the allowed components (research R7, level 5).
 * - `text`: free text written by the composer: placeholders allowed, digits forbidden outside them.
 * - `textArrays`: arrays of labels, or untyped props (`Col.data`, `Stack.children`) where a literal string
 *   would be shown as is; literal strings in them follow the free-text rule.
 * - `identifiers`: ids that are not shown as text (no digit check).
 * Enum props are not listed: the parser already restricts them. A test checks that every string prop of the
 * schema is classified, so a new component cannot skip the digit check.
 */
export const TEXT_PROPS: Readonly<
    Record<string, { text?: readonly string[]; textArrays?: readonly string[]; identifiers?: readonly string[] }>
> = Object.freeze({
    Stack: { textArrays: ['children'] },
    Card: {},
    CardHeader: { text: ['title', 'subtitle'] },
    TextContent: { text: ['text'] },
    Callout: { text: ['title', 'description'] },
    Separator: {},
    Table: {},
    Col: { text: ['label'], textArrays: ['data'] },
    BarChart: { text: ['xLabel', 'yLabel'], textArrays: ['labels'] },
    HorizontalBarChart: { text: ['xLabel', 'yLabel'], textArrays: ['labels'] },
    Series: { text: ['category'] },
    PieChart: { textArrays: ['labels'] },
    Tabs: {},
    TabItem: { text: ['trigger'], identifiers: ['value'] },
    PlaceMap: { text: ['caption'], textArrays: ['rows'] },
    ZoneMap: { text: ['caption'], textArrays: ['rows'], identifiers: ['value'] },
    WeekGrid: { text: ['caption'], textArrays: ['rows'], identifiers: ['value'] },
});

export function isTextProp(component: string, prop: string): boolean {
    return TEXT_PROPS[component]?.text?.includes(prop) ?? false;
}

export function isTextArrayProp(component: string, prop: string): boolean {
    return TEXT_PROPS[component]?.textArrays?.includes(prop) ?? false;
}
