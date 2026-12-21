import type { ComponentRenderProps } from '@openuidev/react-lang';
import { useMemo, useState, type ReactNode } from 'react';
import type { NumberFormat } from '../../../modules/types.js';
import { formatDate, formatNumber } from '../../format.js';
import { fillText } from '../../texts.js';
import { asArray, textOf, useReport } from '../context.js';
import { ExternalLink, safeHref } from '../markdown.js';
import { PAGE_SIZE } from './chart-data.js';

interface ColNode {
    props?: { label?: string; data?: unknown; type?: string; format?: NumberFormat };
}

interface Column {
    label: string;
    data: unknown[];
    numeric: boolean;
    format?: NumberFormat;
}

const AD_LIBRARY = /^https:\/\/(www\.)?facebook\.com\/ads\/library\//i;

/** Longer texts (ad copy, notes) wrap in a wider cell instead of being cut. */
const LONG_TEXT = 36;
/** Texts longer than this (ad copy, never a name) turn the table into cards on phones. */
const CARD_TEXT = 90;

/** A web address without scheme, "www." and tracking parameters; the link itself keeps the full address. */
export const shownUrl = (url: string): string =>
    url
        .replace(/^https?:\/\/(www\.)?/i, '')
        .replace(/[?#].*$/, '')
        .replace(/\/$/, '');

const isLongText = (text: string) => text.length > LONG_TEXT && !safeHref(text);

const isMissing = (v: unknown) => v === null || v === undefined || v === '' || (typeof v === 'number' && !isFinite(v));

/** Sort on the raw value; missing values always last (FR-020). */
export function compareCells(a: unknown, b: unknown, direction: 1 | -1): number {
    const ma = isMissing(a);
    const mb = isMissing(b);
    if (ma || mb) return ma === mb ? 0 : ma ? 1 : -1;
    if (typeof a === 'number' && typeof b === 'number') return (a - b) * direction;
    return textOf(a).localeCompare(textOf(b)) * direction;
}

function Cell({ value, column }: { value: unknown; column: Column }): ReactNode {
    const { numberLocale, texts } = useReport();
    if (isMissing(value)) return <span className="r-missing">—</span>;
    if (column.numeric && typeof value === 'number') return formatNumber(value, column.format, numberLocale);
    if (typeof value === 'boolean') return value ? '✓' : '';
    const text = textOf(value);
    const href = typeof value === 'string' ? safeHref(value) : undefined;
    if (href) {
        const shown = AD_LIBRARY.test(href) ? texts['link.adLibrary'] : shownUrl(text);
        return <ExternalLink href={href}>{shown}</ExternalLink>;
    }
    return formatDate(text, numberLocale);
}

export function Table({ props }: ComponentRenderProps<{ columns: ColNode[] }>) {
    const { texts } = useReport();
    const columns: Column[] = useMemo(
        () =>
            (props.columns ?? [])
                .filter((c) => c?.props)
                .map((c) => {
                    const data = asArray(c.props!.data);
                    const format = c.props!.format;
                    const numeric =
                        !!format ||
                        (c.props!.type === 'number' && data.every((v) => isMissing(v) || typeof v === 'number'));
                    return { label: c.props!.label ?? '', data, numeric, ...(format ? { format } : {}) };
                }),
        [props.columns],
    );
    // Tables with long texts become one card per row on phones: the text would sit off-screen otherwise.
    const cards =
        columns.length > 2 &&
        columns.some((c) => !c.numeric && c.data.some((v) => textOf(v).length > CARD_TEXT && !safeHref(textOf(v))));
    const [sort, setSort] = useState<{ col: number; dir: 1 | -1 } | null>(null);
    const [page, setPage] = useState(0);
    const rowCount = columns.reduce((n, c) => Math.max(n, c.data.length), 0);

    const order = useMemo(() => {
        const idx = Array.from({ length: rowCount }, (_, i) => i);
        if (sort) {
            const data = columns[sort.col]?.data ?? [];
            idx.sort((a, b) => compareCells(data[a], data[b], sort.dir) || a - b);
        }
        return idx;
    }, [rowCount, sort, columns]);

    if (columns.length === 0 || rowCount === 0) return <p className="r-empty">{texts['table.empty']}</p>;

    const pages = Math.ceil(rowCount / PAGE_SIZE);
    const current = Math.min(page, pages - 1);
    // The first text column (the name) stays in sight on phones while a table without cards scrolls.
    const nameColumn = columns.findIndex((c) => !c.numeric);
    const visible = order.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
    const toggle = (col: number) => {
        setPage(0);
        setSort((s) => {
            if (s?.col !== col) return { col, dir: columns[col]?.numeric ? -1 : 1 };
            return { col, dir: s.dir === 1 ? -1 : 1 };
        });
    };

    return (
        <div className="r-table-wrap">
            <div className="r-table-scroll">
                <table className={cards ? 'r-table r-cards' : 'r-table'}>
                    <thead>
                        <tr>
                            {columns.map((c, i) => (
                                <th
                                    key={i}
                                    className={c.numeric ? 'r-num' : i === nameColumn ? 'r-name' : undefined}
                                    aria-sort={sort?.col === i ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}
                                >
                                    <button
                                        type="button"
                                        onClick={() => toggle(i)}
                                        title={fillText(texts['table.sort'], { column: c.label })}
                                    >
                                        {c.label}
                                        <span className="r-sort" aria-hidden="true">
                                            {sort?.col === i ? (sort.dir === 1 ? '▲' : '▼') : ''}
                                        </span>
                                    </button>
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {visible.map((row) => (
                            <tr key={row}>
                                {columns.map((c, i) => {
                                    const value = c.data[row];
                                    const text = c.numeric ? '' : textOf(value);
                                    const kind = c.numeric
                                        ? 'r-num'
                                        : safeHref(text)
                                          ? 'r-link'
                                          : isLongText(text)
                                            ? 'r-long'
                                            : '';
                                    const cellClass = `${kind}${i === nameColumn ? ' r-name' : ''}`.trim() || undefined;
                                    return (
                                        <td
                                            key={i}
                                            className={cellClass}
                                            data-label={cards ? c.label : undefined}
                                            title={text || undefined}
                                        >
                                            <Cell value={value} column={c} />
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {pages > 1 ? (
                <div className="r-pager">
                    <button type="button" disabled={current === 0} onClick={() => setPage(current - 1)}>
                        {texts['table.previous']}
                    </button>
                    <span>{fillText(texts['table.page'], { page: String(current + 1), pages: String(pages) })}</span>
                    <button type="button" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>
                        {texts['table.next']}
                    </button>
                </div>
            ) : null}
        </div>
    );
}
