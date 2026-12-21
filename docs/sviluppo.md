# Sviluppo

Istruzioni per chi sviluppa l'actor (il README alla radice è la pagina dello Store, in inglese). Vedi anche `CLAUDE.md`, i principi in `.specify/memory/constitution.md` e i requisiti in `docs/requisiti.md`.

## Comandi

```bash
npm ci
npm run check
npm run start:dev
```

Il progetto segue [spec-kit](https://github.com/github/spec-kit): principi in `.specify/memory/constitution.md`, requisiti in `docs/requisiti.md`, specifiche in `specs/`.

## Mappa con sfondo stradale (spec 014)

Accesa per impostazione, gratis e senza account: durante la run l'actor scarica da OpenFreeMap (`tiles.openfreemap.org`) le tessere vettoriali dell'area delle mappe (di solito 2–6, al massimo 24, 4 richieste in parallelo, User-Agent `gmaps-market-report/<build> (Apify Actor)`), le disegna in un unico SVG (stile chiaro Positron: strade, acqua, verde, nomi) e lo incorpora nel report. A OpenFreeMap vanno solo livello e numeri delle tessere, mai dati delle attività.

| Variabile          | Valore                                                                 |
| ------------------ | ---------------------------------------------------------------------- |
| `REPORT_MAP_TILES` | `on` o assente (predefinito): accesa; `off`: spenta, nessuna richiesta |

Se OpenFreeMap non risponde entro 20 s, risponde in modo inatteso o il disegno supera 700 KB anche col dettaglio ridotto, la mappa usa lo sfondo neutro con una nota al lettore. Le vecchie variabili di Geoapify (`GEOAPIFY_API_KEY`, `REPORT_MAP_USAGE_TOKEN`, `REPORT_MAP_DAILY_CREDITS`) sono ignorate e si possono togliere dall'actor.

Tessere dei test: `test/fixtures/map-tiles/` (Milano e New York, versione dei dati in `tilejson.json`), rigenerabili con `npx tsx scripts/fetch-map-fixtures.ts` (dal cloud: `--on-apify --confirm-paid-run`, meno di 0,001 $). Anteprime con la mappa: `npx tsx scripts/render-preview.ts --map-fixtures`.

## Registrazione anonima (spec 013)

Accesa solo con le variabili d'ambiente dell'actor; senza, nessuna scrittura. Un record per run nel dataset con nome del mese (`gmaps-report-telemetry-AAAA-MM`) sull'account del gestore; dettagli in `specs/013-query-telemetry/`.

| Variabile                           | Valore                                                                             |
| ----------------------------------- | ---------------------------------------------------------------------------------- |
| `REPORT_TELEMETRY`                  | `on` per accendere, `off` (predefinito) per spegnere                               |
| `REPORT_TELEMETRY_TOKEN`            | Token Apify del gestore con permessi limitati, solo "Create" sui dataset (segreto) |
| `REPORT_TELEMETRY_DATASET_PREFIX`   | Prefisso dei dataset, predefinito `gmaps-report-telemetry`                         |
| `REPORT_TELEMETRY_OPERATOR_USER_ID` | User id del gestore: le sue run sono marcate come "run dell'operatore" nei record  |

Cancellazione dopo 6 mesi: actor privato `actors/telemetry-cleanup` (con lo stesso token segreto), avviato da una pianificazione mensile. Lettura: `npx tsx scripts/telemetry-report.ts --from AAAA-MM`.

## Report sull'andamento a richiesta (spec 015)

```bash
NODE_USE_ENV_PROXY=1 npx tsx scripts/business-report.ts --from AAAA-MM [--to AAAA-MM] [--exclude-days AAAA-MM-GG[,AAAA-MM-GG..AAAA-MM-GG]]
```

Legge in sola lettura, con `APIFY_TOKEN` del gestore, le statistiche e i prezzi dell'actor pubblico, i consumi del ciclo dell'account e la telemetria del periodo e di quello precedente; scrive `report.html` (pagina in italiano per il telefono, senza script) e `riepilogo.md` in `out/business-report/<da>_<a>/`. `--file records.json` usa record salvati al posto della telemetria online. Niente LLM; costa solo le letture dei dataset (circa 0,0004 $ ogni 1.000 record, sotto 0,001 $ per report). I ricavi sono una stima dagli eventi addebitati (intervallo tra fascia più economica e più cara); i valori esatti stanno in console, Development > Insights > Analytics, che non ha API. `--exclude-days` toglie dai conteggi i giorni di prova fatti da un secondo account.

Quando Marco lo chiede in chat, il thread: esegue il comando dal cloud; copia `report.html` in `/mnt/project-files/` come `index.html` (lo strumento degli artifact legge solo da lì) e lo pubblica come artifact privato (non come file allegato: sul telefono Android l'HTML allegato si vede come codice); risponde con il link e le righe di `riepilogo.md`.

## Prezzi

Listino di riferimento in `scripts/pricing/prices.ts`; dopo un cambio di prezzo nella console aggiornare il file e rigenerare le tabelle di `docs/prezzi.md` e `README.md` con `npx tsx scripts/pricing/build-tables.ts` (un test controlla che siano aggiornate). Passi di pubblicazione in `docs/lancio.md`.
