/** Day names of the supported languages, index 0 = Monday ... 6 = Sunday. */
export const DAY_NAMES = Object.freeze({
    it: ['lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'domenica'],
    en: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'],
} as const);

export type DayLanguage = keyof typeof DAY_NAMES;

/** Lowercase, trimmed, accents removed ("Lunedì" -> "lunedi"). */
function fold(name: string): string {
    return name.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
}

const LOOKUP = new Map<string, { index: number; language: DayLanguage }>();
for (const language of Object.keys(DAY_NAMES) as DayLanguage[]) {
    DAY_NAMES[language].forEach((name, index) => LOOKUP.set(fold(name), { index, language }));
}

/** Day index (0 = Monday) for an Italian or English day name, accent- and case-insensitive; null if unknown. */
export function dayIndex(name: string): number | null {
    return LOOKUP.get(fold(name))?.index ?? null;
}

/** Language of a day name, or null if the name is not known. */
export function dayLanguage(name: string): DayLanguage | null {
    return LOOKUP.get(fold(name))?.language ?? null;
}
