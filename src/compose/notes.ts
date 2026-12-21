import { COMPOSE_CONFIG } from './config.js';
import type { GeneratedText, UserNote, UserNoteCode } from './types.js';

const MESSAGES: Record<UserNoteCode, string> = {
    'no-module-available': 'No analysis can run on this dataset.',
    'question-not-covered':
        'Part of the question is not covered by the available analyses; the standard report is shown.',
    'category-not-found': 'A category in the question is not present in the data.',
    'module-unavailable': 'The analysis needed for the question cannot run on this dataset.',
    'selection-fallback': 'The question could not be turned into a valid analysis; the standard report is shown.',
    'layout-fallback': 'The custom layout could not be validated; a standard layout is shown.',
    'llm-unavailable': 'The language model was not available; the standard report or layout is shown.',
    'input-too-large': 'The request for the language model was too large; the standard report or layout is shown.',
    'render-fallback': 'The custom layout could not be displayed; a standard layout is shown.',
    'map-basemap-unavailable': 'The street map could not be loaded; places are shown on a plain background.',
    'question-number-unused': 'Some numbers in the question were not applied as filters; check the settings used:',
    'run-params-invalid': 'This requested analysis could not be set up and is not shown:',
    'run-params-default': 'This analysis uses its default settings because the request limit was reached:',
    'spending-limit-reduced': 'Fewer places were collected than requested, to stay within your maximum cost per run:',
};

/** English base message of a note code (the page translates it, spec 005). */
export function noteBaseMessage(code: UserNoteCode): string {
    return MESSAGES[code];
}

const cap = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** Builds a note from the closed list (FR-024). `extra` is code-generated (e.g. a 001 reason). */
export function note(code: UserNoteCode, extra?: string, generated?: string[]): UserNote {
    const message = extra ? `${MESSAGES[code]} ${extra}` : MESSAGES[code];
    const details: GeneratedText[] | undefined = generated?.length
        ? generated.map((g) => ({ generated: cap(g, COMPOSE_CONFIG.MAX_GENERATED_CHARS) }))
        : undefined;
    return { code, message, ...(details ? { details } : {}) };
}

/** Keeps the first note of each code+message, in order. */
export function dedupeNotes(notes: UserNote[]): UserNote[] {
    const seen = new Set<string>();
    return notes.filter((n) => {
        const key = `${n.code}|${n.message}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}
