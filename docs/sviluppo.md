# Sviluppo

Istruzioni per chi sviluppa l'actor (il README alla radice è la pagina dello Store, in inglese). Vedi anche `CLAUDE.md`, i principi in `.specify/memory/constitution.md` e i requisiti in `docs/requisiti.md`.

## Comandi

```bash
npm ci
npm run check
npm run start:dev
```

Il progetto segue [spec-kit](https://github.com/github/spec-kit): principi in `.specify/memory/constitution.md`, requisiti in `docs/requisiti.md`, specifiche in `specs/`.

## Registrazione anonima

Accesa solo con le variabili d'ambiente dell'actor; senza, nessuna scrittura. Un record per run nel dataset con nome del mese (`meta-ads-report-telemetry-AAAA-MM`) sull'account del gestore.

| Variabile                           | Valore                                                                             |
| ----------------------------------- | ---------------------------------------------------------------------------------- |
| `REPORT_TELEMETRY`                  | `on` per accendere, `off` (predefinito) per spegnere                               |
| `REPORT_TELEMETRY_TOKEN`            | Token Apify del gestore con permessi limitati, solo "Create" sui dataset (segreto) |
| `REPORT_TELEMETRY_DATASET_PREFIX`   | Prefisso dei dataset, predefinito `meta-ads-report-telemetry`                         |
| `REPORT_TELEMETRY_OPERATOR_USER_ID` | User id del gestore: le sue run sono marcate come "run dell'operatore" nei record  |

Cancellazione dopo 6 mesi: l'actor privato `gmaps-report-telemetry-cleanup` del primo progetto, avviato da una seconda pianificazione mensile con input `{"prefix": "meta-ads-report-telemetry"}`; cancella solo i dataset creati con il suo token, quindi va usato lo stesso token nelle due variabili. Lettura: `npx tsx scripts/telemetry-report.ts --from AAAA-MM`.

## Prezzi

Listino di riferimento in `scripts/pricing/prices.ts`; dopo un cambio di prezzo su Apify aggiornare il file e rigenerare le tabelle di `docs/prezzi.md` e `README.md` con `npx tsx scripts/pricing/build-tables.ts` (un test controlla che siano aggiornate). Passi di pubblicazione in `docs/lancio.md`.
