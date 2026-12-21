# Tasks: Report sugli annunci dei concorrenti (Meta Ad Library)

**Stato**: approvati (Claude, su delega di Marco del 2026-12-21). Spec: [spec.md](spec.md), piano: [plan.md](plan.md).

## Fase 1 – Base

- [ ] T001 Copiare il primo actor (`src`, `test`, `scripts`, `actors`, `.actor`, `.github`, configurazioni) escludendo `specs`, `spike`, `docs` vecchi e la storia git
- [ ] T002 Rinominare pacchetto, actor (`meta-ads-competitor-report`), titoli e descrizioni in `.actor/`
- [ ] T003 `npm ci` e `npm run check` sulla base copiata (punto di partenza)

## Fase 2 – Dati (US1, US4)

- [ ] T004 Fixture reali in `test/fixtures/` (curious_coder, ufficiale) e test di integrità delle fixture
- [ ] T005 Tipo `Ad`, `DatasetProfile`, `QualityReport`, `ModuleId` in `src/data/types.ts`
- [ ] T006 `raw-schema.ts`: riconoscimento dei due formati e schema minimo
- [ ] T007 `normalize.ts`: da riga grezza ad `Ad` (testo senza segnaposto, formato, durata, piattaforme, copertura UE, dominio)
- [ ] T008 `offers.ts`: dizionari di offerte e angoli (it/en/es/de/fr) con test su esempi reali
- [ ] T009 `profile.ts`, `quality.ts`, `sample-check.ts`: copertura, esclusioni (politici, errori, duplicati), pagine non trovate, disponibilità moduli, rifiuto senza addebito
- [ ] T010 Test di dati: normalizzazione sulle due fixture, rifiuto di un dataset di Google Maps

## Fase 3 – Input e acquisizione (US1, US2, US4)

- [ ] T011 `src/input.ts` e `.actor/input_schema.json` (FR-001–FR-005) con test
- [ ] T012 `scraper-input.ts` e `search.ts` per curious_coder (pagine, parola chiave, stato, paese, limiti)
- [ ] T013 `pricing.ts` e limite di spesa dello scraper (prezzo unico per annuncio + avvio)
- [ ] T014 Modalità dataset: limite 1.000 righe, due formati
- [ ] T015 Test di acquisizione con gateway finto

## Fase 4 – Moduli (US1, US2, US3)

- [ ] T016 Modulo `advertisers`
- [ ] T017 Modulo `longevity`
- [ ] T018 Modulo `calendar`
- [ ] T019 Modulo `messaging`
- [ ] T020 Modulo `audience`
- [ ] T021 Modulo `explore` sulle colonne di `Ad`
- [ ] T022 Catalogo, rimozione dei moduli vecchi, test di catalogo e dei sei moduli sulle fixture

## Fase 5 – Composizione e rendering (US1, US3)

- [ ] T023 Prompt di scelta e impaginazione, categorie e domande d'esempio per gli annunci
- [ ] T024 Impaginazione di riserva per i sei moduli
- [ ] T025 Rendering: via mappa e componenti dei luoghi; formati giorni e date; link sicuri; etichette e testi it/en
- [ ] T026 Libreria OpenUI rigenerata (`scripts/build-openui-spec.ts`) e test del rendering (anche testi ostili)

## Fase 6 – Output, addebito, telemetria

- [ ] T027 `ads.json`, riepilogo v1, eventi `report` e `ad-analyzed`, schemi `.actor/` di output e dataset
- [ ] T028 Pipeline completa con gateway e LLM finti (US1–US4) e test di nessun addebito sugli errori
- [ ] T029 Telemetria con prefisso nuovo; actor di pulizia aggiornato

## Fase 7 – Pulizia

- [ ] T030 Codice morto e test vecchi rimossi; script non più validi rimossi
- [ ] T031 Prezzi in `scripts/pricing/prices.ts`, README provvisorio, `docs/sviluppo.md`, CLAUDE.md aggiornato
- [ ] T032 `npm run check` verde, CI verde, PR aperta

## Fase 8 – Run reali (tetto 5 $, registro in `docs/spese.md`)

- [ ] T033 Actor privato sull'account di Marco, build dal branch
- [ ] T034 10 domande reali su due casi (inserzionisti inglesi, parola chiave italiana); `docs/run-reali.md`
- [ ] T035 Correzioni dalle run reali, merge su `main`
