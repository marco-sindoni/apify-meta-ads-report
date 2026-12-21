import type { ReactNode } from 'react';
import type { PageConfig } from '../../types.js';
import { useReport } from '../context.js';

/** Fixed header and footer of the report (FR-024, US6). */
export function Frame({ config, children }: { config: PageConfig; children: ReactNode }) {
    const { texts } = useReport();
    return (
        <div className="r-page">
            <header className="r-header">
                <h1>{config.header.title}</h1>
                <p className="r-meta">
                    <span>{config.header.source}</span>
                    <span>{config.header.places}</span>
                    <span>{config.header.generated}</span>
                </p>
                {config.filters.length > 0 ? (
                    <section className="r-filters" aria-label={texts['header.filters']}>
                        <h2>{texts['header.filters']}</h2>
                        <ul>
                            {config.filters.map((f, i) => (
                                <li key={i}>
                                    <strong>{f.title}</strong>
                                    {f.items.length > 0 ? (
                                        f.items.map((item, k) => (
                                            <span key={k} className="r-filter">
                                                {item.label}: {item.value}
                                            </span>
                                        ))
                                    ) : (
                                        <span className="r-filter">{texts['header.noFilters']}</span>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </section>
                ) : null}
            </header>
            <main className="r-main">{children}</main>
            <footer className="r-footer">
                {config.notes.length > 0 ? (
                    <section className="r-notes" aria-label={texts['footer.notes']}>
                        <h2>{texts['footer.notes']}</h2>
                        <ul>
                            {config.notes.map((n, i) => (
                                <li key={i} data-code={n.code}>
                                    <span>{n.message}</span>
                                    {n.generated.map((g, k) => (
                                        <span key={k} className="r-generated" title={texts['footer.generated']}>
                                            <span className="r-generated-label">{texts['footer.generated']}:</span> {g}
                                        </span>
                                    ))}
                                </li>
                            ))}
                        </ul>
                    </section>
                ) : null}
                <p className="r-provenance">{texts['footer.provenance']}</p>
            </footer>
        </div>
    );
}
