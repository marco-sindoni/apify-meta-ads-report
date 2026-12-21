/** Questions of the real runs (spec 001 T034), with the choice expected from the LLM. */

/** The summary fields the checks need (src/output/summary.ts). */
export interface SummaryView {
    language?: string;
    modules: { runId: string; module: string; params: Record<string, unknown> }[];
    layout: string;
    notes: { code: string }[];
}

export type CaseName = 'gymshark' | 'mattress';

export interface RealQuestion {
    data: CaseName;
    language: 'en' | 'it';
    question: string;
    /** In Italian, for docs/run-reali.md. */
    expected: string;
    check: (s: SummaryView, selection: string) => boolean;
}

const runs = (s: SummaryView, module: string) => s.modules.filter((m) => m.module === module);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const hasNote = (s: SummaryView, ...codes: string[]) => s.notes.some((n) => codes.includes(n.code));

export const QUESTIONS: readonly RealQuestion[] = [
    {
        data: 'gymshark',
        language: 'en',
        question: 'Which ads has Gymshark kept running the longest?',
        expected: 'longevity (o explore ordinato per durata)',
        check: (s) =>
            runs(s, 'longevity').length > 0 || runs(s, 'explore').some((r) => r.params.sortBy === 'daysRunning'),
    },
    {
        data: 'gymshark',
        language: 'en',
        question: 'When does Gymshark launch most of its ads during the year?',
        expected: 'calendar',
        check: (s) => runs(s, 'calendar').length > 0,
    },
    {
        data: 'gymshark',
        language: 'en',
        question: 'Who sees these ads? Age, gender and countries',
        expected: 'audience',
        check: (s) => runs(s, 'audience').length > 0,
    },
    {
        data: 'gymshark',
        language: 'en',
        question: 'Show me the video ads that have been running for at least 60 days',
        expected: 'explore con video e almeno 60 giorni (o longevity con 60 giorni)',
        check: (s) =>
            runs(s, 'explore').some((r) => list(r.params.formats).includes('video') && r.params.minDays === 60) ||
            runs(s, 'longevity').some((r) => r.params.minDays === 60),
    },
    {
        data: 'gymshark',
        language: 'en',
        question: 'How much does Gymshark spend on these ads?',
        expected: 'parte non coperta dichiarata',
        check: (s, selection) => hasNote(s, 'question-not-covered') || selection === 'default',
    },
    {
        data: 'mattress',
        language: 'it',
        question: 'Quali sconti e offerte promuovono i marchi di materassi?',
        expected: 'messaging',
        check: (s) => runs(s, 'messaging').length > 0,
    },
    {
        data: 'mattress',
        language: 'it',
        question: 'Chi fa più annunci tra questi concorrenti?',
        expected: 'advertisers (o explore per inserzionista)',
        check: (s) =>
            runs(s, 'advertisers').length > 0 || runs(s, 'explore').some((r) => r.params.groupBy === 'advertiser'),
    },
    {
        data: 'mattress',
        language: 'it',
        question: 'Confronta Eminflex e Permaflex: cosa promettono nei loro annunci?',
        expected: 'messaging con i due inserzionisti',
        check: (s) =>
            runs(s, 'messaging').some((r) => {
                const names = list(r.params.advertisers).join('|');
                return /Eminflex/.test(names) && /Permaflex/.test(names);
            }) || runs(s, 'messaging').length === 2,
    },
    {
        data: 'mattress',
        language: 'it',
        question: 'Quali annunci parlano di "memory" e offrono la spedizione gratuita?',
        expected: 'explore con testo e offerta',
        check: (s) =>
            runs(s, 'explore').some(
                (r) =>
                    /memory/i.test(String(r.params.textContains)) && list(r.params.offers).includes('freeShipping'),
            ),
    },
    {
        data: 'mattress',
        language: 'it',
        question: 'Dammi una panoramica completa di questi annunci',
        expected: 'almeno tre moduli',
        check: (s) => new Set(s.modules.map((m) => m.module)).size >= 3,
    },
];

/** Real searches through the scraper (paid per ad). */
export const SEARCHES: readonly { label: string; input: Record<string, unknown> }[] = [
    {
        label: 'S1 inserzionisti',
        input: {
            question: 'Which ads keep running the longest, and what do they offer?',
            advertisers: ['https://www.facebook.com/Gymshark'],
            maxAdsPerAdvertiser: 20,
        },
    },
    {
        label: 'S2 parola chiave',
        input: { keyword: 'materasso', country: 'IT', maxAds: 40, reportLanguage: 'it' },
    },
];
