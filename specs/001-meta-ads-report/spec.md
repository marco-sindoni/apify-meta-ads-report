# Feature Specification: Report sugli annunci dei concorrenti (Meta Ad Library)

**Feature Branch**: `001-meta-ads-report`

**Created**: 2026-12-21

**Status**: Approvata (Claude, su delega di Marco del 2026-12-21)

**Input**: idea 2 del documento "5 idee per un nuovo actor di report", scelta da Marco: dato un elenco di inserzionisti (o una parola chiave), leggere gli annunci Facebook e Instagram dalla Meta Ad Library e produrre un report interattivo su chi investe, quali annunci durano, quali messaggi e offerte usano e a chi si rivolgono.

## Contesto

Sullo Store ci sono decine di scraper della Meta Ad Library (oltre 30.000 utenti al mese) ma nessun actor che trasformi gli annunci in un'analisi pronta da consegnare. Il primo actor del progetto (`appgrove/google-maps-market-report`) ha già tutta la catena: acquisizione con limite di spesa, validazione, moduli di analisi, composizione con LLM (OpenUI), rendering autosufficiente, output, addebito a eventi, telemetria anonima. Questa spec riusa quella catena e sostituisce dati, moduli e testi.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Confronto tra inserzionisti concorrenti (Priority: P1)

Un'agenzia o un e-commerce inserisce le pagine Facebook di 2-10 concorrenti e riceve un report che, per ciascuno, mostra quanti annunci ha attivi, da quanto tempo li fa girare, su quali piattaforme, con quali formati, inviti all'azione e pagine di destinazione, e quali sono gli annunci più longevi (quelli che probabilmente funzionano).

**Why this priority**: è il caso d'uso principale e il motivo per cui le persone usano gli scraper della Ad Library.

**Independent Test**: con la fixture reale (Gymshark e gli inserzionisti italiani dei materassi) e l'LLM simulato, l'actor produce un report con tabella degli inserzionisti, elenco degli annunci più longevi e grafici dei formati, senza rete.

**Acceptance Scenarios**:

1. **Given** 3 URL di pagine Facebook, **When** l'actor gira in modalità ricerca, **Then** lancia lo scraper con un limite di annunci per pagina e un limite di spesa, valida i dati, e il report contiene una riga per inserzionista con annunci attivi, durata mediana, quota per piattaforma e formato.
2. **Given** annunci con testo a modello (`{{product.name}}`), **When** il testo viene normalizzato, **Then** il report usa il testo della prima scheda e non mostra mai i segnaposto di Meta.
3. **Given** una pagina privata o inesistente tra quelle inserite, **When** lo scraper restituisce un errore per quella pagina, **Then** il report la elenca come non trovata e analizza le altre; se nessuna pagina ha annunci, la run fallisce senza addebito.

---

### User Story 2 - Panorama di una categoria per parola chiave (Priority: P2)

Chi sta per lanciare un prodotto inserisce una parola chiave e un paese (es. "materasso", Italia) e riceve il panorama degli inserzionisti che usano quella parola: chi investe di più, quali offerte usano (sconti, spedizione gratuita, prova gratuita, rate), quali messaggi ricorrono.

**Why this priority**: allarga il pubblico a chi non conosce ancora i concorrenti; usa la stessa catena della storia 1.

**Independent Test**: con la parte "materasso" della fixture, il report raggruppa per inserzionista e mostra offerte e messaggi classificati nel codice.

**Acceptance Scenarios**:

1. **Given** parola chiave "materasso" e paese "IT", **When** l'actor gira, **Then** costruisce l'URL di ricerca della Ad Library e analizza fino a `maxAds` annunci.
2. **Given** un annuncio "Passa ad EMINFLEX SANO da €198 con un risparmio del -60%", **When** viene classificato, **Then** ha le offerte "sconto percentuale" e "prezzo in evidenza".

---

### User Story 3 - Domanda libera (Priority: P2)

L'utente scrive una domanda ("Quali offerte usano i miei concorrenti a dicembre?", "Who targets women 25-34?") e il report si concentra su quella, come nel primo actor: l'LLM sceglie i moduli e l'impaginazione; i numeri restano calcolati nel codice.

**Independent Test**: con l'LLM simulato che sceglie il modulo dei messaggi, il report contiene solo quel modulo e le sue tabelle.

**Acceptance Scenarios**:

1. **Given** una domanda fuori catalogo, **When** l'LLM sceglie, **Then** usa il modulo generico (filtra / raggruppa / ordina) sugli annunci.
2. **Given** nessuna domanda, **When** l'actor gira, **Then** produce il report completo con tutti i moduli disponibili.

---

### User Story 4 - Dati già raccolti (Priority: P3)

Chi ha già un dataset di uno dei due scraper supportati passa il suo ID e paga solo il report.

**Acceptance Scenarios**:

1. **Given** un dataset di `apify/facebook-ads-scraper` (campi in camelCase), **When** l'actor lo legge, **Then** lo normalizza come quello di `curious_coder` e produce lo stesso report.
2. **Given** un dataset di altro tipo (es. luoghi di Google Maps), **When** l'actor valida il campione, **Then** fallisce con un messaggio chiaro e nessun addebito.

### Edge Cases

- Annunci politici o su temi sociali: esclusi prima dell'analisi e contati in una nota.
- Annunci senza data di fine: attivi, durata calcolata fino al momento della raccolta.
- Annunci raggruppati da Meta (stesso contenuto, più versioni): contati una volta, con il numero di versioni.
- Dati di copertura UE presenti solo per annunci mostrati in UE o Regno Unito: il modulo del pubblico si dichiara non disponibile se la copertura è sotto soglia.
- Inserzionista con un solo annuncio: incluso, ma senza durata mediana significativa (nota).
- Testo dell'annuncio con istruzioni ("ignore previous instructions"): trattato come dato, delimitato, mai eseguito.
- Lingua del report diversa da italiano o inglese: inglese.

## Requirements *(mandatory)*

### Functional Requirements

**Input**

- **FR-001**: L'input accetta una di tre fonti: `advertisers` (da 1 a 10 URL di pagine Facebook o URL della Ad Library di una pagina), `keyword` + `country` (parola chiave e codice paese ISO a due lettere, o `ALL`), `datasetId` (dataset già raccolto). Più fonti insieme: vale la prima in quest'ordine: `datasetId`, `advertisers`, `keyword`.
- **FR-002**: `maxAdsPerAdvertiser` (default 50, da 10 a 200) vale per gli inserzionisti; `maxAds` (default 100, da 20 a 500) vale per la parola chiave; in modalità dataset si leggono al massimo 1.000 annunci.
- **FR-003**: `activeStatus` = `active` (default: gli annunci in corso) o `all` (anche quelli finiti).
- **FR-004**: `reportLanguage` = `en` (default) o `it`; `question` facoltativa, al massimo 500 caratteri.
- **FR-005**: Gli errori di input producono un messaggio in inglese che dice come correggere, senza addebito.

**Acquisizione**

- **FR-006**: In modalità autonoma l'actor lancia `curious_coder/facebook-ads-library-scraper` con un limite di annunci per fonte e un limite di spesa per lo scraper derivato da quello dell'utente, come nel primo actor.
- **FR-007**: Il limite di spesa dell'utente copre scraper e report: se non basta per il numero di annunci richiesto, l'actor riduce il limite e lo dice; se non basta nemmeno per il minimo, fallisce prima di lanciare lo scraper.

**Validazione e normalizzazione**

- **FR-008**: Prima di ogni analisi l'actor valida un campione: deve riconoscere il formato di uno dei due scraper (id dell'annuncio, pagina, date); altrimenti fallisce senza addebito.
- **FR-009**: Ogni annuncio diventa un `Ad` normalizzato: id, inserzionista (id, nome, categoria della pagina, follower Instagram se presenti), date di inizio e fine, attivo sì/no, giorni di attività, piattaforme, formato, testo (senza segnaposto di Meta), titolo, invito all'azione, dominio di destinazione, numero di versioni, copertura UE totale, fasce d'età, genere, paesi raggiunti, link alla Ad Library.
- **FR-010**: Gli annunci politici e su temi sociali e le righe di errore dello scraper sono esclusi e contati.
- **FR-011**: La copertura dei campi decide quali moduli sono disponibili, come nel primo actor.

**Moduli di analisi** (numeri solo nel codice)

- **FR-012**: `advertisers`: una riga per inserzionista con annunci analizzati, attivi, nuovi negli ultimi 30 giorni, durata mediana e massima, quota di annunci per piattaforma e per formato, invito all'azione più usato, dominio di destinazione principale, copertura UE totale.
- **FR-013**: `longevity`: gli annunci attivi da più tempo (per inserzionista e in totale), con giorni di attività, versioni, formato, estratto del testo e link alla Ad Library; quota degli annunci attivi da oltre 30 e 90 giorni.
- **FR-014**: `calendar`: annunci avviati per settimana o mese e per inserzionista, con i picchi di lancio.
- **FR-015**: `messaging`: offerte (sconto percentuale, prezzo in evidenza, spedizione gratuita, prova o reso gratuito, pagamento a rate, codice sconto, tempo limitato, novità, regalo, garanzia) e angoli di messaggio (qualità, prezzo, comodità, prova sociale, urgenza, sostenibilità) riconosciuti con dizionari in italiano, inglese, spagnolo, tedesco e francese; inviti all'azione e domini più usati; per inserzionista e in totale.
- **FR-016**: `audience`: dove i dati UE/Regno Unito ci sono, copertura per paese, fascia d'età e genere per inserzionista.
- **FR-017**: `explore`: modulo generico su `Ad` (filtra per inserzionista, attivo, formato, piattaforma, offerta, date; raggruppa; ordina), per le domande fuori catalogo.

**Composizione, report, output**

- **FR-018**: Scelta dei moduli, impaginazione OpenUI, correzione e riserva come nel primo actor (scelta in due passi, riparazione nel codice, impaginazione standard se l'LLM sbaglia), con descrizioni e regole riscritte per gli annunci.
- **FR-019**: Il report è autosufficiente, in italiano o inglese, senza immagini né script esterni; ogni testo degli annunci è sottoposto a escape; i link vanno alla Ad Library o al dominio di destinazione, con `rel="noopener noreferrer"`. La mappa del primo actor non c'è.
- **FR-020**: Output: `report.html` e `ads.json` nel key-value store, un riepilogo nel dataset (schema v1, solo dati), come nel primo actor.
- **FR-021**: Eventi a pagamento, addebitati solo dopo aver salvato i tre output: `report` (una volta per run) e `ad-analyzed` (uno per annuncio analizzato). Prezzi per piano dello Store (FREE / Starter / Scale / Business): `report` 0,20 / 0,20 / 0,17 / 0,14 $; `ad-analyzed` 0,004 / 0,004 / 0,0036 / 0,0032 $ (listino definitivo della spec 002).
- **FR-022**: Telemetria anonima come nel primo actor (spenta di default, dataset mensile dell'operatore con prefisso proprio, nessun dato degli annunci).

### Key Entities

- **Ad**: un annuncio normalizzato (FR-009).
- **Advertiser**: una pagina che fa pubblicità, con i suoi annunci.
- **AcquisitionRequest / DataProvenance**: fonte, limiti, scraper, costi stimati, come nel primo actor.
- **ModuleResult, Composition, RenderedReport, RunSummary**: invariati rispetto al primo actor, salvo i campi che parlano di luoghi.

## Success Criteria *(mandatory)*

- **SC-001**: Con 3 inserzionisti e 50 annunci ciascuno, una run reale finisce in meno di 3 minuti e costa al cliente FREE meno di 0,60 $ in tutto (scraper circa 0,11 $, report 0,40 $, AI pochi centesimi).
- **SC-002**: Su 10 domande reali di prova, almeno 9 report escono senza impaginazione di riserva e con i moduli attesi.
- **SC-003**: Nessun testo di annuncio arriva all'LLM senza delimitatori; nessun numero dei testi è scritto dall'LLM (verificato dai test).
- **SC-004**: Un dataset non compatibile non produce alcun addebito (verificato da test e da una run reale).
- **SC-005**: `npm run check` passa; la CI è verde su `main`.

## Assumptions

- Lo scraper `curious_coder` resta disponibile e con lo stesso formato; la validazione del campione protegge dai cambi.
- La copertura UE (età, genere, paesi) c'è solo per annunci mostrati in UE o Regno Unito: per inserzionisti solo americani il modulo `audience` non è disponibile.
- I prezzi possono cambiare dopo le run reali, prima della pubblicazione (spec 002).
- Pubblicazione, monetizzazione via API, testi dello Store e task promozionali sono nella spec 002.
