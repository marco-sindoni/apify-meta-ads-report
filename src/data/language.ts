import { dayLanguage } from './hours/days.js';
import type { RawPlace } from './raw-schema.js';
import type { Language } from './types.js';

const SUPPORTED = new Set(['it', 'en']);

/** Row language from the `language` field ("it", "en-GB"...), else from day names; null if undetermined. */
export function detectRowLanguage(row: RawPlace): Language | null {
    if (typeof row.language === 'string' && row.language.trim() !== '') {
        const code = row.language.trim().toLowerCase().split(/[-_]/)[0] ?? '';
        return SUPPORTED.has(code) ? (code as Language) : 'unsupported';
    }
    for (const entry of row.openingHours ?? []) {
        const language = dayLanguage(entry.day);
        if (language) return language;
    }
    return null;
}

/** Dataset language = most frequent row language (ties: it, then en); no determined row => unsupported. */
export function detectDatasetLanguage(rows: readonly RawPlace[]): Language {
    const counts: Record<Language, number> = { it: 0, en: 0, unsupported: 0 };
    for (const row of rows) {
        const language = detectRowLanguage(row);
        if (language) counts[language]++;
    }
    const order: Language[] = ['it', 'en', 'unsupported'];
    let best: Language = 'unsupported';
    let bestCount = 0;
    for (const language of order) {
        if (counts[language] > bestCount) {
            best = language;
            bestCount = counts[language];
        }
    }
    return best;
}
