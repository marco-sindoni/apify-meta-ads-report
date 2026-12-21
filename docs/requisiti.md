# Actor "Meta Ads Competitor Report" – requisiti

Stato: **Deciso** = deciso (da Marco o da Claude su sua delega del 2026-12-21) · **Proposto** · **Fatto**

Priorità: **MVP** = necessario al primo lancio · **Dopo** = successivo al lancio

## 1. Origine e regole

| ID | Requisito | Stato | Priorità |
|---|---|---|---|
| O1 | Idea scelta da Marco il 2026-12-21 tra 5 proposte (documento "5 idee per un nuovo actor di report"): annunci dei concorrenti dalla Meta Ad Library. La prima scelta (recensioni Google) è stata scartata perché compass offre già un'analisi AI dei concorrenti a 0,025 $ per concorrente | Deciso | MVP |
| O2 | Base di codice: copia del primo actor (`apify-gmaps-report-actor` @ `7facaa2`), adattata | Deciso | MVP |
| O3 | Delega: Claude decide spec, piano, task, merge e pubblicazione senza chiedere; tetto di spesa 5 $ per tutte le run reali del progetto | Deciso | MVP |
| O4 | Promozione: 7 task pubblici in inglese (pagine di atterraggio SEO), creati via API (`scripts/launch/tasks.ts`) | Fatto | MVP |
| O5 | Al termine: pagina HTML per Marco con i soli passi manuali, con le spunte | Deciso | MVP |

## 2. Dati

| ID | Requisito | Stato | Priorità |
|---|---|---|---|
| D1 | Scraper in modalità autonoma: `curious_coder/facebook-ads-library-scraper` (0,00075 $ ad annuncio, prezzo unico; 10.700 utenti/mese; 99,8% di run riuscite negli ultimi 30 giorni) | Deciso | MVP |
| D2 | Modalità dataset: accetta l'output di `curious_coder/facebook-ads-library-scraper` e di `apify/facebook-ads-scraper` | Deciso | MVP |
| D3 | Esclusione degli annunci politici e su temi sociali | Deciso | MVP |
| D4 | Nessuna immagine o video nel report (URL firmati di Meta che scadono, e nessuna risorsa esterna): testo dell'annuncio e link alla Ad Library | Deciso | MVP |
| D5 | Miniature degli annunci incorporate nel report | Proposto | Dopo |

## 3. Analisi

| ID | Requisito | Stato | Priorità |
|---|---|---|---|
| A1 | Numeri nel codice, LLM solo per scelta dei moduli, impaginazione e testi con segnaposto (costituzione I) | Deciso | MVP |
| A2 | Moduli: inserzionisti a confronto, annunci più longevi, calendario dei lanci, messaggi e offerte, pubblico UE, modulo generico | Deciso | MVP |
| A3 | Classificazione di offerte e angoli di messaggio con dizionari nel codice (it, en, es, de, fr) | Deciso | MVP |
| A4 | Classificazione con LLM economico per gli annunci che i dizionari non coprono | Proposto | Dopo |
| A5 | Confronto nel tempo (monitoraggio con run programmate e differenze dalla run precedente) | Proposto | Dopo |

## 4. Report e prezzo

| ID | Requisito | Stato | Priorità |
|---|---|---|---|
| R1 | Report in italiano o inglese (campo di input), come il primo actor | Deciso | MVP |
| R2 | Prezzo a evento: `report` + `ad-analyzed`, con sconti per piano dello Store; cifre nella spec 001; impostato via API il 2026-12-21 | Fatto | MVP |
