# Tasks: Report sugli annunci dei concorrenti (Meta Ad Library)

**Stato**: approvati (Claude, su delega di Marco del 2026-12-21). Spec: [spec.md](spec.md), piano: [plan.md](plan.md).

## Fase 1 – Base

- [x] T001 Copiare il primo actor (`src`, `test`, `scripts`, `actors`, `.actor`, `.github`, configurazioni) escludendo `specs`, `spike`, `docs` vecchi e la storia git
- [x] T002 Rinominare pacchetto, actor (`meta-ads-competitor-report`), titoli e descrizioni in `.actor/`
- [x] T003 `npm ci` e `npm run check` sulla base copiata (punto di partenza)

## Fase 2 – Dati (US1, US4)

- [x] T004 Fixture reali in `test/fixtures/` (curious_coder, ufficiale) e test di integrità delle fixture
- [x] T005 Tipo `Ad`, `DatasetProfile`, `QualityReport`, `ModuleId` in `src/data/types.ts`
- [x] T006 `raw-schema.ts`: riconoscimento dei due formati e schema minimo
- [x] T007 `normalize.ts`: da riga grezza ad `Ad` (testo senza segnaposto, formato, durata, piattaforme, copertura UE, dominio)
- [x] T008 `offers.ts`: dizionari di offerte e angoli (it/en/es/de/fr) con test su esempi reali
- [x] T009 `profile.ts`, `quality.ts`, `sample-check.ts`: copertura, esclusioni (politici, errori, duplicati), pagine non trovate, disponibilità moduli, rifiuto senza addebito
- [x] T010 Test di dati: normalizzazione sulle due fixture, rifiuto di un dataset di Google Maps

## Fase 3 – Input e acquisizione (US1, US2, US4)

- [x] T011 `src/input.ts` e `.actor/input_schema.json` (FR-001–FR-005) con test
- [x] T012 `scraper-input.ts` e `search.ts` per curious_coder (pagine, parola chiave, stato, paese, limiti)
- [x] T013 `pricing.ts` e limite di spesa dello scraper (prezzo unico per annuncio + avvio)
- [x] T014 Modalità dataset: limite 1.000 righe, due formati
- [x] T015 Test di acquisizione con gateway finto

## Fase 4 – Moduli (US1, US2, US3)

- [x] T016 Modulo `advertisers`
- [x] T017 Modulo `longevity`
- [x] T018 Modulo `calendar`
- [x] T019 Modulo `messaging`
- [x] T020 Modulo `audience`
- [x] T021 Modulo `explore` sulle colonne di `Ad`
- [x] T022 Catalogo, rimozione dei moduli vecchi, test di catalogo e dei sei moduli sulle fixture

## Fase 5 – Composizione e rendering (US1, US3)

- [x] T023 Prompt di scelta e impaginazione, categorie e domande d'esempio per gli annunci
- [x] T024 Impaginazione di riserva per i sei moduli
- [x] T025 Rendering: via mappa e componenti dei luoghi; formati giorni e date; link sicuri; etichette e testi it/en
- [x] T026 Libreria OpenUI rigenerata (`scripts/build-openui-spec.ts`) e test del rendering (anche testi ostili)

## Fase 6 – Output, addebito, telemetria

- [x] T027 `ads.json`, riepilogo v1, eventi `report` e `ad-analyzed`, schemi `.actor/` di output e dataset
- [x] T028 Pipeline completa con gateway e LLM finti (US1–US4) e test di nessun addebito sugli errori
- [x] T029 Telemetria con prefisso nuovo; pulizia mensile con l'actor esistente del primo progetto (input `prefix`)

## Fase 7 – Pulizia

- [x] T030 Codice morto e test vecchi rimossi; script non più validi rimossi
- [x] T031 Prezzi in `scripts/pricing/prices.ts`, README provvisorio, `docs/sviluppo.md`, CLAUDE.md aggiornato
- [x] T032 `npm run check` verde, CI verde, PR aperta

## Fase 8 – Run reali (tetto 5 $, registro in `docs/spese.md`)

- [x] T033 Actor privato sull'account di Marco, build dal branch
- [x] T034 10 domande reali su due casi (inserzionisti inglesi, parola chiave italiana); `docs/run-reali.md`
- [x] T035 Correzioni dalle run reali, merge su `main`

## Esito delle run reali (2026-12-21)

- 10 scelte attese su 10 e 10 impaginazioni scritte dall'AI su 10 (`docs/run-reali.md`), costo totale nel registro `docs/spese.md`.
- Corretti: grafico a torta sempre "No data" (difetto ereditato dal primo actor), etichette sovrapposte sul telefono, filtri della domanda non applicati, titoli "Top 10" sopra tabelle più lunghe, terzo concorrente senza annunci quando le pagine precedenti superavano il limite (`count` dello scraper), testo della nota sulla domanda coperta solo in parte.
