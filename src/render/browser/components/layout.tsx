import type { ComponentRenderProps } from '@openuidev/react-lang';
import { useState, type ReactNode } from 'react';
import { Boundary } from '../Boundary.js';
import { textOf, useReport } from '../context.js';
import { Markdown } from '../markdown.js';

type Props<P> = ComponentRenderProps<P>;

interface FlexProps {
    direction?: 'row' | 'column';
    gap?: string;
    align?: string;
    justify?: string;
    wrap?: boolean;
}

const GAP: Record<string, string> = { none: '0', xs: '4px', s: '8px', m: '16px', l: '24px', xl: '32px', '2xl': '48px' };
const JUSTIFY: Record<string, string> = {
    start: 'flex-start',
    center: 'center',
    end: 'flex-end',
    between: 'space-between',
    around: 'space-around',
    evenly: 'space-evenly',
};
const ALIGN: Record<string, string> = {
    start: 'flex-start',
    center: 'center',
    end: 'flex-end',
    stretch: 'stretch',
    baseline: 'baseline',
};

function flexStyle(p: FlexProps, defaultGap: string) {
    return {
        gap: GAP[p.gap ?? defaultGap] ?? GAP.m,
        ...(p.align ? { alignItems: ALIGN[p.align] } : {}),
        ...(p.justify ? { justifyContent: JUSTIFY[p.justify] } : {}),
    };
}

/** Renders each child in its own error boundary (FR-010). */
function Children({ items, renderNode }: { items: unknown; renderNode: (v: unknown) => ReactNode }) {
    const { texts } = useReport();
    const list = Array.isArray(items) ? items : [items];
    return (
        <>
            {list.map((child, i) =>
                child === null || child === undefined ? null : (
                    <Boundary key={i} fallback={texts['section.unavailable']}>
                        {renderNode(child)}
                    </Boundary>
                ),
            )}
        </>
    );
}

export function Stack({ props, renderNode }: Props<FlexProps & { children: unknown[] }>) {
    const dir = props.direction ?? 'column';
    return (
        <div className={`r-stack r-${dir}${props.wrap ? ' r-wrap' : ''}`} style={flexStyle(props, 'm')}>
            <Children items={props.children} renderNode={renderNode} />
        </div>
    );
}

export function Card({ props, renderNode }: Props<FlexProps & { children: unknown[]; variant?: string }>) {
    const dir = props.direction ?? 'column';
    return (
        <section
            className={`r-card r-card-${props.variant ?? 'card'} r-${dir}${props.wrap ? ' r-wrap' : ''}`}
            style={flexStyle(props, 's')}
        >
            <Children items={props.children} renderNode={renderNode} />
        </section>
    );
}

export function CardHeader({ props }: Props<{ title?: string; subtitle?: string }>) {
    return (
        <header className="r-card-header">
            {props.title ? <h2>{props.title}</h2> : null}
            {props.subtitle ? <p className="r-subtitle">{props.subtitle}</p> : null}
        </header>
    );
}

export function TextContent({ props }: Props<{ text: string; size?: string }>) {
    return (
        <div className={`r-text r-text-${props.size ?? 'default'}`}>
            <Markdown text={String(props.text ?? '')} />
        </div>
    );
}

export function Callout({ props }: Props<{ variant: string; title: string; description: unknown }>) {
    // A column of a table (e.g. the notes of a run) is a list, one item per row; without rows there is nothing to say.
    const items = Array.isArray(props.description)
        ? props.description.map((d) => textOf(d)).filter(Boolean)
        : undefined;
    if (items?.length === 0) return null;
    const text = items ? (items.length === 1 ? items[0]! : items.map((i) => `- ${i}`).join('\n')) : props.description;
    return (
        <div className={`r-callout r-callout-${props.variant ?? 'info'}`} role="note">
            {props.title ? <strong className="r-callout-title">{props.title}</strong> : null}
            <div className="r-text">
                <Markdown text={String(text ?? '')} />
            </div>
        </div>
    );
}

export function Separator({ props }: Props<{ orientation?: string }>) {
    return <hr className={`r-separator r-separator-${props.orientation ?? 'horizontal'}`} />;
}

interface TabItemNode {
    props?: { value?: string; trigger?: string; content?: unknown };
}

export function Tabs({ props, renderNode }: Props<{ items: TabItemNode[] }>) {
    const items = (props.items ?? []).filter((item) => item?.props?.value != null);
    const [active, setActive] = useState(0);
    if (items.length === 0) return null;
    const current = Math.min(active, items.length - 1);
    return (
        <div className="r-tabs">
            <div className="r-tablist" role="tablist">
                {items.map((item, i) => (
                    <button
                        key={i}
                        type="button"
                        role="tab"
                        aria-selected={i === current}
                        className={i === current ? 'r-tab r-tab-active' : 'r-tab'}
                        onClick={() => setActive(i)}
                    >
                        {item.props?.trigger ?? ''}
                    </button>
                ))}
            </div>
            <div className="r-tabpanel" role="tabpanel">
                <Children items={items[current]?.props?.content ?? []} renderNode={renderNode} />
            </div>
        </div>
    );
}

/** TabItem, Col and Series are read by their parents. */
export const Nothing = () => null;
