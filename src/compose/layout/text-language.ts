import { stripPlaceholders } from './placeholders.js';

/**
 * Wrong-language check for the texts the LLM writes (spec 012, rule "every report fully in its own language").
 * Deterministic and offline: two small lexicons of common words that exist in only one of the two languages the
 * report texts support. Loanwords used in both (lead, top, web, rating, email, report...) and words spelled the same
 * in both (zone, media, solo, come, dove...) are in neither list, and
 * words in no list are ignored, so names and data words never count.
 */
const ENGLISH = new Set(
    `the of and to with without for by from on at or is are was were be been this that these those there their its
    not all more most less than who what where when which how why your you we our can could should will would have
    has had do does into over under between after before until while during against near very about each every some
    many few such also only still here other others yes none unknown open opened closed close opening hours hour day
    days week weekly weekend night late evening morning monday tuesday wednesday thursday friday saturday sunday
    found declared relative places place zones score scores reviews review name names phone website websites missing
    gap gaps underserved served list ranking contact contacts call priority priorities best worst highest lowest
    average median total share restaurants restaurant pharmacies pharmacy shops shop stores store neighborhood
    neighbourhood district postal code group groups count number numbers nearby map table chart results result
    summary overview analysis covered uncovered coverage filters filter high low small large big new first last
    second percent people customers customer owner owners unclaimed claimed module modules catalog available
    cannot write writes written answer answers question questions predictions prediction forecast forecasts sales
    revenue price prices income ad ads advertiser advertisers advertise running started launched launch
    launches longest shortest offer offers discount discounts shipping month months quarter year years men women age
    ages country countries reach reached formats platforms message messages angle angles landing page pages share
    competitor competitors their recent recently audience people`.split(/\s+/),
);

const ITALIAN = new Set(
    `il gli un uno una di del dello della dei degli delle da dal dalla dai dalle nel nella nei nelle sul sulla sui
    con senza tra fra che chi cosa quando quale quali è sono non più meno anche ancora ogni tutti tutte tutto questo
    questa questi queste ora orari orario giorno giorni settimana settimanale domenica lunedì martedì mercoledì
    giovedì venerdì sabato sera notte mattina aperte aperti aperto aperta chiuse chiuso chiusi chiusa zona attività
    locali farmacie farmacia ristoranti ristorante negozi negozio recensioni recensione voto voti punteggio nome
    nomi telefono sito siti lacune lacuna mancanti mancano manca trovati trovate trovato dichiarati dichiarate
    dichiarato fascia fasce scoperte scoperta scoperto coperte coperta servite servita poco pochi poche molto molti
    migliori migliore peggiori prioritari prioritarie priorità contattare contatti contatto quartiere quartieri
    gruppo gruppi altri altre altro totale mediana classifica elenco mappa tabella grafico sintesi rispetto alle
    agli al allo alla ed ma se già qui perché sotto sopra dopo prima fino durante vicino alta bassi bassa nuovo
    nuove nuovi primo prime primi ultimi persone clienti cliente proprietari rivendicate rivendicata rivendicato
    nessuno nessuna sì poco tardi sempre mai annuncio annunci inserzionista inserzionisti concorrente concorrenti
    corso avviati avviato lanci lancio offerta offerte sconto sconti spedizione mese mesi trimestre anno anni uomini
    donne età paese paesi copertura formato formati piattaforma piattaforme messaggio messaggi leva leve pagina pagine
    durata recenti pubblico`.split(/\s+/),
);

const LEXICONS: Record<string, ReadonlySet<string>> = { en: ENGLISH, it: ITALIAN };

/** Words of a text in reading order, with whether each starts with a capital letter. */
function words(text: string): { word: string; capital: boolean; initial: boolean }[] {
    const out: { word: string; capital: boolean; initial: boolean }[] = [];
    let initial = true;
    for (const m of stripPlaceholders(text).matchAll(/[\p{L}']+|[.!?:;]/gu)) {
        const token = m[0];
        if (/^[.!?:;]$/.test(token)) {
            initial = true;
            continue;
        }
        out.push({ word: token.toLowerCase(), capital: /^\p{Lu}/u.test(token), initial });
        initial = false;
    }
    return out;
}

/**
 * The language a text is written in instead of `language`, or undefined when it reads as `language` (or cannot be
 * told). A text is foreign when it has more words of another lexicon than of its own, and either at least two of them
 * or none of its own. In English reports, capitalised words inside a sentence are skipped:
 * they are names ("La Pergola"), not Italian words.
 */
export function foreignLanguage(text: string, language: string): string | undefined {
    const own = language.toLowerCase().split(/[-_]/)[0] ?? '';
    const ownLexicon = LEXICONS[own];
    // Languages without a lexicon: only English leaks are told apart (prompts and data names are in English).
    const others = ownLexicon ? Object.entries(LEXICONS).filter(([code]) => code !== own) : [['en', ENGLISH] as const];
    const list = words(text).filter((w) => !(own === 'en' && w.capital && !w.initial));
    if (list.length === 0) return undefined;
    const native = ownLexicon ? list.filter((w) => ownLexicon.has(w.word)).length : 0;
    for (const [code, lexicon] of others) {
        const foreign = list.filter((w) => lexicon.has(w.word) && !ownLexicon?.has(w.word)).length;
        if (foreign > native && (foreign >= 2 || native === 0)) return code;
    }
    return undefined;
}
