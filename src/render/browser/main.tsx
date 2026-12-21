/** Entry of the report page: reads the embedded blocks and renders the program (contracts/render.md). */
import { Renderer } from '@openuidev/react-lang';
import { createRoot } from 'react-dom/client';
import type { PageConfig } from '../types.js';
import type { PageTextKey } from '../texts.js';
import { Boundary } from './Boundary.js';
import { Frame } from './components/Frame.js';
import { ReportContext } from './context.js';
import { reportLibrary } from './library.js';
import './theme.css';

function readJson<T>(id: string): T {
    const el = document.getElementById(id);
    return JSON.parse(el?.textContent ?? 'null') as T;
}

const config = readJson<PageConfig>('report-config');
const program = readJson<string>('report-program');
const data = readJson<Record<string, unknown>>('report-data') ?? {};

/** The only data tool: serves the embedded results by key (O8). */
const toolProvider = {
    get_report_data: async (args: Record<string, unknown>) => {
        const key = typeof args.key === 'string' ? args.key : '';
        return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
};

const settings = {
    numberLocale: config.numberLocale,
    texts: config.texts as Record<PageTextKey, string>,
    basemap: config.basemap,
};

function App() {
    return (
        <ReportContext.Provider value={settings}>
            <Frame config={config}>
                {program ? (
                    <Boundary fallback={settings.texts['section.unavailable']}>
                        <Renderer.Root
                            response={program}
                            library={reportLibrary}
                            toolProvider={toolProvider}
                            publishObservability={false}
                        >
                            <Renderer.Content />
                        </Renderer.Root>
                    </Boundary>
                ) : null}
            </Frame>
        </ReportContext.Provider>
    );
}

const container = document.getElementById('report');
if (container) createRoot(container).render(<App />);
