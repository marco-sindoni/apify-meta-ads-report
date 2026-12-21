import { createContext, useContext } from 'react';
import type { PageTextKey } from '../texts.js';
import type { Basemap } from '../types.js';

export interface ReportSettings {
    numberLocale: string;
    texts: Record<PageTextKey, string>;
    basemap: Basemap | null;
}

export const ReportContext = createContext<ReportSettings>({
    numberLocale: 'en-US',
    texts: {} as Record<PageTextKey, string>,
    basemap: null,
});

export const useReport = () => useContext(ReportContext);

/** Plain text of a value from the data: strings, numbers, label objects, arrays of them. */
export function textOf(value: unknown): string {
    if (value === null || value === undefined) return '';
    if (typeof value === 'string') return value;
    if (typeof value === 'number' || typeof value === 'boolean') return String(value);
    if (Array.isArray(value)) return value.map(textOf).filter(Boolean).join(', ');
    if (typeof value === 'object') {
        const o = value as Record<string, unknown>;
        if (typeof o.label === 'string') return o.label;
        if (typeof o.untrusted === 'string') return o.untrusted;
        if (typeof o.message === 'string') return o.message;
        if (typeof o.name === 'string') return o.name;
    }
    return '';
}

export const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
