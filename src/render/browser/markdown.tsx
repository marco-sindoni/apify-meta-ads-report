/**
 * Reduced markdown for generated text (research R5): paragraphs, bullet and numbered lists, **bold**, *italic*
 * and [links](https://…). Everything becomes React text nodes; raw HTML, images and code are shown as text.
 */
import type { ReactNode } from 'react';

const SAFE_URL = /^https?:\/\//i;

export function safeHref(url: string): string | undefined {
    const trimmed = url.trim();
    if (!SAFE_URL.test(trimmed)) return undefined;
    try {
        const parsed = new URL(trimmed);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : undefined;
    } catch {
        return undefined;
    }
}

export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
    return (
        <a href={href} target="_blank" rel="noopener noreferrer nofollow">
            {children}
        </a>
    );
}

const INLINE = /(\*\*([^*]+)\*\*|\*([^*\s][^*]*)\*|(?<!!)\[([^\]]+)\]\(([^)\s]+)\))/g;

export function inline(text: string, keyPrefix = 'i'): ReactNode[] {
    const out: ReactNode[] = [];
    let last = 0;
    let n = 0;
    for (const m of text.matchAll(INLINE)) {
        const index = m.index ?? 0;
        if (index > last) out.push(text.slice(last, index));
        const key = `${keyPrefix}${n++}`;
        if (m[2] !== undefined) out.push(<strong key={key}>{m[2]}</strong>);
        else if (m[3] !== undefined) out.push(<em key={key}>{m[3]}</em>);
        else {
            const href = safeHref(m[5] ?? '');
            out.push(
                href ? (
                    <ExternalLink key={key} href={href}>
                        {m[4]}
                    </ExternalLink>
                ) : (
                    m[0]
                ),
            );
        }
        last = index + m[0].length;
    }
    if (last < text.length) out.push(text.slice(last));
    return out;
}

const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;

export function Markdown({ text }: { text: string }) {
    const blocks: ReactNode[] = [];
    const lines = text.replace(/\r\n?/g, '\n').split('\n');
    let paragraph: string[] = [];
    let list: { ordered: boolean; items: string[] } | undefined;
    const flushParagraph = () => {
        if (paragraph.length) {
            const k = `p${blocks.length}`;
            blocks.push(<p key={k}>{inline(paragraph.join(' '), k)}</p>);
        }
        paragraph = [];
    };
    const flushList = () => {
        if (list) {
            const k = `l${blocks.length}`;
            const items = list.items.map((item, i) => <li key={i}>{inline(item, `${k}-${i}-`)}</li>);
            blocks.push(list.ordered ? <ol key={k}>{items}</ol> : <ul key={k}>{items}</ul>);
        }
        list = undefined;
    };
    for (const line of lines) {
        const bullet = BULLET.exec(line);
        const numbered = bullet ? null : NUMBERED.exec(line);
        if (bullet || numbered) {
            flushParagraph();
            const ordered = !!numbered;
            if (list && list.ordered !== ordered) flushList();
            list ??= { ordered, items: [] };
            list.items.push((bullet ?? numbered)![1]!);
        } else if (line.trim() === '') {
            flushParagraph();
            flushList();
        } else {
            flushList();
            paragraph.push(line.trim().replace(/^#{1,6}\s+/, ''));
        }
    }
    flushParagraph();
    flushList();
    return <>{blocks}</>;
}
