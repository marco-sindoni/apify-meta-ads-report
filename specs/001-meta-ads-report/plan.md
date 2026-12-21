# Implementation Plan: Report sugli annunci dei concorrenti (Meta Ad Library)

**Branch**: `001-meta-ads-report` | **Date**: 2026-12-21 | **Spec**: [spec.md](spec.md)

**Stato**: approvato (Claude, su delega di Marco del 2026-12-21)

## Sintesi

Si parte da una copia del primo actor (`apify-gmaps-report-actor` @ `7facaa2`, 15.000 righe in `src/`, circa 1.100 test) e si sostituisce il dominio: il modello `Place` diventa `Ad`, lo scraper compass diventa `curious_coder/facebook-ads-library-scraper`, i quattro moduli (lead, densità, orari, esplora) diventano sei moduli sugli annunci. Restano quasi invariati: composizione con LLM (scelta in due passi, impaginazione OpenUI, riparazione, riserva), rendering autosufficiente, output e addebito, limite di spesa, telemetria, script di prezzi e anteprime. Si tolgono mappa, griglia oraria e componenti legati ai luoghi.

Ricerca, modello dei dati, contratti e guida rapida sono in questo file (una sola funzionalità, base già nota): è una deviazione voluta dalla struttura a più file di spec-kit.

## Contesto tecnico

- TypeScript strict, Node 22, ESM, Apify SDK 4, Zod 4, Vitest 4, Playwright 1.63 (browser preinstallato), OpenUI (`@openuidev/lang-core`, `@openuidev/react-lang`), React 19, esbuild.
- LLM: proxy OpenRouter di Apify (`apify/openrouter`), stessi modelli del primo actor (Haiku per scelta e impaginazione, riserva DeepSeek).
- Fixture reali: `test/fixtures/ads-curious-coder.json` (121 righe: 60 Gymshark, 60 per "materasso" in Italia, 1 errore "Page is private") e `test/fixtures/ads-apify-official.json` (20 righe Gymshark, camelCase).

## Verifica della costituzione

| Principio | Come lo rispetta il piano |
|---|---|
| I. Calcolo nel codice | Tutti i moduli sono funzioni pure; offerte e angoli con dizionari nel codice; all'LLM solo profilo, aggregati, top-K; testi con segnaposto |
| II. Validare prima | `sample-check` riconosce i due formati; dataset incompatibile → `Actor.fail` senza eventi |
| III. Dati non fidati | Testi degli annunci come `UntrustedText`; escape nel renderer; link solo http(s) con `noopener noreferrer`; nessuna immagine esterna |
| IV. Dati di aziende | Nessun dato di utenti; esclusione annunci politici; contenuti brandizzati solo come nome pagina |
| V. Test su dati reali | Test di normalizzazione e moduli sulle due fixture; LLM simulato |
| VI. Catalogo | Sei moduli Zod nel catalogo, `explore` per il resto |
| VII. Costi | Limiti di annunci con massimi rigidi; limite di spesa dello scraper; prezzi in `scripts/pricing/prices.ts` |

## Ricerca (decisioni)

- **R1 Scraper**: `curious_coder/facebook-ads-library-scraper` (0,00075 $ ad annuncio, prezzo unico per tutti i piani, più 0,00005 $ di avvio). Input: `urls` (pagine o URL della Ad Library), `limitPerSource`, `count`, `scrapeAdDetails: true` (porta la copertura UE senza costi in più), `scrapePageAds.activeStatus`, `scrapePageAds.countryCode`. Alternativa ufficiale (`apify/facebook-ads-scraper`, 0,0058 $) supportata solo come dataset: 8 volte più cara.
- **R2 URL per parola chiave**: `https://www.facebook.com/ads/library/?active_status=<active|all>&ad_type=all&country=<CC|ALL>&q=<keyword>&search_type=keyword_unordered&media_type=all`.
- **R3 Limite dello scraper**: lo scraper può superare `limitPerSource` fino a 30 annunci; il limite di spesa passato con `maxTotalChargeUsd` copre il caso. Il minimo accettato dallo scraper per `maxTotalChargeUsd` va verificato alla prima run reale (compass rifiutava sotto 0,50 $); in caso di rifiuto, si riserva il minimo come nel primo actor.
- **R4 Testo dell'annuncio**: `snapshot.body.text` se non contiene segnaposto `{{...}}`, altrimenti il primo `cards[].body` non vuoto; idem per il titolo (`snapshot.title` / `cards[].title`). Testi tagliati a 1.000 caratteri.
- **R5 Formato**: `snapshot.display_format` (IMAGE, VIDEO, CAROUSEL, DCO, DPA, ...) normalizzato in `image | video | carousel | dynamic | other` (DCO e DPA = dinamico).
- **R6 Durata**: giorni tra `start_date` e `end_date` se non attivo, tra `start_date` e la data di raccolta se attivo (le date di fine degli attivi sono stime di Meta).
- **R7 Copertura UE**: `transparency_by_location.eu_transparency` (o `aaa_info`) e `uk_transparency`: totale, paesi, fasce d'età e genere. Solo per annunci con dettagli.
- **R8 Politici**: righe con `categories` che contengono `POLITICAL` o con dati di spesa (`spend`) sono escluse.
- **R9 Dizionari**: offerte e angoli con espressioni regolari per it/en/es/de/fr, testate su esempi reali della fixture. Un annuncio può avere più offerte.
- **R10 Lingua del report**: campo `reportLanguage`, non dedotta dai dati (gli annunci di una pagina sono in più lingue).

## Modello dei dati

```ts
Ad = {
  id: string; libraryUrl: string;
  advertiserId: string; advertiserName: string; advertiserCategory: string | null;
  igFollowers: number | null; pageLikes: number | null;
  startDate: string; endDate: string | null; active: boolean; daysRunning: number;
  platforms: Platform[];            // facebook | instagram | messenger | audience_network | threads
  format: 'image' | 'video' | 'carousel' | 'dynamic' | 'other';
  text: string | null; title: string | null; cta: string | null; ctaType: string | null;
  landingDomain: string | null; landingUrl: string | null;
  versions: number;                  // collation_count, min 1
  euReach: number | null; reachCountries: { country: string; reach: number }[];
  ageGenderReach: { age: string; male: number; female: number; unknown: number }[];
  brandedPartner: string | null;
  offers: OfferCode[]; angles: AngleCode[];   // computed by code at normalization
  source: 'search' | 'dataset'; inputUrl: string | null;
}
```

- `DatasetProfile`: `adCount`, `advertiserCount`, copertura di `text`, `landing`, `euReach`, `ageGender`, `endDate`, `platforms`.
- `QualityReport`: righe lette/valide/escluse (`political`, `errors`, `duplicates`), `notFoundSources` (URL con errore dello scraper), disponibilità dei moduli.
- `ModuleId`: `advertisers | longevity | calendar | messaging | audience | explore`.

## Contratti

- **Input** (`.actor/input_schema.json` = `src/input.ts`): `advertisers[]`, `keyword`, `country` (default `ALL`), `datasetId`, `maxAdsPerAdvertiser` (50, 10–200), `maxAds` (100, 20–500), `activeStatus` (`active`), `reportLanguage` (`en`), `question`.
- **Moduli** (tabelle per riferimento):
  - `advertisers.table` (una riga per inserzionista), `advertisers.formats`, `advertisers.platforms`.
  - `longevity.ads` (annunci attivi più longevi), `longevity.byAdvertiser`.
  - `calendar.byPeriod` (periodo × inserzionista: annunci avviati), `calendar.peaks`.
  - `messaging.offers`, `messaging.angles`, `messaging.ctas`, `messaging.domains`, `messaging.byAdvertiser`, `messaging.examples` (estratti con offerta).
  - `audience.countries`, `audience.ageGender`, `audience.byAdvertiser`.
  - `explore.*` come nel primo actor, sulle colonne di `Ad`.
- **Output**: `report.html`, `ads.json` (annunci normalizzati e colonne dei moduli per annuncio), riepilogo v1 nel dataset (`adsAnalyzed`, `advertisers`, moduli, metriche principali, link).
- **Eventi**: `report` (una volta), `ad-analyzed` (per annuncio analizzato). Prezzi in FR-021.

## Struttura del codice (cambi rispetto al primo actor)

```
src/acquire/   scraper-input.ts (curious_coder), search.ts (pagine o parola chiave), pricing.ts (prezzo unico)
src/data/      raw-schema.ts (due formati), normalize.ts (Ad), offers.ts (dizionari), profile.ts, quality.ts, sample-check.ts
src/modules/   advertisers/, longevity/, calendar/, messaging/, audience/, explore/ (colonne di Ad); via leads, density, hours, weekband
src/compose/   testi dei prompt e categorie riscritti per gli annunci; logica invariata
src/render/    via map/, PlaceMap, ZoneMap, WeekGrid, MapStage; nuovi formati numerici (giorni, data); etichette it/en
src/output/    places.json → ads.json; place-analyzed → ad-analyzed
src/telemetry/ prefisso dataset `meta-ads-report-telemetry-AAAA-MM`
actors/telemetry-cleanup/  stesso actor, prefisso nuovo
scripts/       restano pricing, render-preview, real-runs, telemetry-report, build-*; via fetch-map-fixtures, business-report (rifatto quando serve), publish-examples (rifatto nella 002)
```

## Fasi

1. **Base**: copia del primo actor, rinomina pacchetto e actor, rimozione di specs/docs vecchi; build verde con i vecchi test (punto di partenza misurabile).
2. **Dati**: fixture, `Ad`, raw-schema, normalizzazione, dizionari, profilo, validazione; test.
3. **Acquisizione e input**: input nuovo, scraper, URL per parola chiave, limite di spesa; test con gateway finto.
4. **Moduli**: sei moduli con test sulle fixture; via i moduli vecchi.
5. **Composizione e rendering**: prompt, catalogo, impaginazione di riserva, componenti, etichette it/en; test e anteprime.
6. **Output, addebito, telemetria**: `ads.json`, eventi, riepilogo; test.
7. **Pulizia**: README provvisorio, docs, CI; `npm run check` verde.
8. **Run reali** (tetto 5 $): build dell'actor privato, 10 domande su 2 casi reali (inglese, italiano), verifica dei report, `docs/run-reali.md`.

## Rischi

- Lo scraper di terze parti cambia formato: la validazione del campione lo blocca senza addebiti; il dataset dello scraper ufficiale resta un'alternativa.
- Copertura UE assente per inserzionisti fuori dall'Europa: il modulo `audience` si dichiara non disponibile.
- Il riuso porta codice morto: la fase 7 lo cerca con `knip`-style grep e lo rimuove.
