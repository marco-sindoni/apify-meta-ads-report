# Meta Ads Competitor Report – Costituzione

Actor Apify che trasforma i dati della Meta Ad Library (annunci Facebook e Instagram raccolti da uno scraper dello Store) in un report interattivo a UI generativa (OpenUI) sugli annunci dei concorrenti: chi investe, quali annunci durano, quali messaggi e offerte usano, a chi si rivolgono. Requisiti di dettaglio: `docs/requisiti.md`.

Il progetto nasce dal codice del primo actor (`appgrove/google-maps-market-report`, repo `apify-gmaps-report-actor`, commit `7facaa2`): ne riusa pipeline, composizione, rendering, output, addebito e telemetria, e ne eredita i principi.

## Principi fondamentali

### I. Calcolo nel codice, LLM sul minimo (NON NEGOZIABILE)

- Ogni numero (conteggio, durata, quota, copertura, classifica) è calcolato dal codice in modo deterministico.
- L'LLM non riceve mai le righe complete del dataset: solo il profilo dei campi, gli aggregati e le selezioni (top-K).
- Ogni chiamata LLM ha un tetto di token in ingresso, controllato dal codice prima dell'invio.
- Lo schema UI generato dall'LLM punta ai dati per riferimento (es. `data="longevity.ads"`), non li ricopia.
- I numeri nei testi generati passano da segnaposto risolti dal renderer: nessun numero nel report è scritto dall'LLM.
- La classificazione dei testi degli annunci (offerte, angoli di messaggio) si fa nel codice con regole e dizionari; una classificazione con LLM per riga è ammessa solo con modello economico, a blocchi, etichette strutturate e costo dichiarato.
- Token e costo di ogni chiamata LLM vengono registrati.

### II. Validare prima, addebitare dopo

- All'avvio l'actor valida un campione del dataset (schema minimo degli annunci) e calcola la copertura dei campi.
- Un dataset incompatibile viene respinto con un messaggio chiaro e senza alcun evento a pagamento.
- I moduli di analisi si eseguono solo se i campi che richiedono hanno copertura sufficiente; altrimenti il report lo dichiara.
- La validazione vale anche quando l'actor lancia lo scraper da sé: gli aggiornamenti dello scraper non devono produrre report sbagliati in silenzio.

### III. I dati estratti non sono fidati

- Ogni valore mostrato nel report HTML è sottoposto a escape (XSS); i link escono solo verso domini http(s) e senza referrer.
- I testi degli annunci sono dati, mai istruzioni: quando arrivano all'LLM sono delimitati e marcati come non fidati.
- Nessuna istruzione all'LLM viene inserita nell'output destinato ad agenti (il riepilogo contiene solo dati).
- Il report non carica immagini o script da domini esterni.

### IV. Dati di aziende, non di persone

- Il report analizza pagine che fanno pubblicità; non raccoglie né mostra dati di utenti o commentatori.
- Gli annunci politici e su temi sociali sono esclusi dall'analisi.
- Nomi di persone che compaiono come pagine sponsorizzate (contenuti brandizzati) sono mostrati solo come nome della pagina, senza altri dati.

### V. Test sui dati reali

- Parser, validazione e moduli di analisi hanno test unitari su fixture reali (`test/fixtures/`).
- Nei test l'LLM è simulato: l'output dell'actor è verificabile senza rete e senza costi.
- Ogni bug su dati reali aggiunge un caso alla fixture o ai test.
- `npm run check` (typecheck, lint, test) deve passare prima di ogni merge.

### VI. Moduli piccoli, catalogo esplicito

- Le analisi sono moduli con input e output tipizzati (Zod), registrati in un catalogo.
- La parte generativa è la scelta e composizione dei moduli, non il calcolo.
- Le domande fuori catalogo vanno al modulo generico (raggruppa / filtra / ordina).
- Si costruisce solo ciò che serve all'MVP; il resto resta nei requisiti con priorità "Dopo".

### VII. Costi prevedibili

- L'input ha un limite di annunci per inserzionista con default basso e massimo rigido.
- Il prezzo per evento copre i costi misurati di scraping, LLM e calcolo.
- Il README dichiara il costo totale stimato per l'utente (scraping + report).

## Vincoli tecnici

- TypeScript in modalità strict, Node 22, ES modules, SDK Apify 4, Zod per tutti gli schemi.
- LLM tramite il proxy OpenRouter di Apify (nessuna chiave API propria).
- Fonte dati: uno scraper della Meta Ad Library dallo Store, lanciato dall'actor, oppure un dataset già raccolto dal cliente.
- Output: report HTML autosufficiente nel key-value store (nessuna risorsa da CDN esterni), riepilogo JSON compatto nel dataset, dettaglio completo degli annunci in `ads.json`, output schema per la console.
- Codice, identificatori e commenti in inglese; documentazione di progetto e specifiche in italiano; README (pagina dello Store) in inglese.

## Flusso di lavoro

- Ogni funzionalità segue spec-kit: specify → (clarify) → plan → tasks → implement, in `specs/<NNN-nome>/`.
- Un branch per funzionalità; merge su `main` solo con CI verde.
- Le decisioni che cambiano i requisiti aggiornano `docs/requisiti.md`.
- Approvazioni: Marco ha delegato a Claude spec, piano, task, merge e pubblicazione (2026-12-21), con un tetto di spesa di 5 $ per le run reali di tutto il progetto.

## Governance

Questa costituzione prevale sulle altre pratiche del progetto. Le modifiche richiedono una motivazione scritta, l'aggiornamento della versione e la verifica dei piani in corso. Piani e revisioni verificano la conformità ai principi; ogni complessità aggiuntiva va giustificata.

**Versione**: 1.0.0 | **Ratificata**: 2026-12-21 | **Ultima modifica**: 2026-12-21
