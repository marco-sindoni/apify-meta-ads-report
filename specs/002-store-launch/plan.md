# Implementation Plan: Lancio nello Store e promozione

**Stato**: approvato (Claude, su delega di Marco del 2026-12-21) · **Spec**: [spec.md](spec.md)

- `scripts/launch/store.ts`: dati puri (testi, prezzi presi da `scripts/pricing/prices.ts`, input di esempio, pianificazione). `scripts/launch/tasks.ts`: i 7 task. Un test controlla lunghezze, conteggi, validità degli input con lo schema dell'actor.
- `scripts/launch.ts <setup|test-tasks|publish|tasks|check> --confirm`: chiama l'API di Apify con `APIFY_TOKEN`. `setup` è privato e reversibile; `test-tasks` è a pagamento; `publish` rende pubblico l'actor; `tasks` crea o aggiorna i task per nome; `check` rilegge tutto.
- Prezzi: `pricingInfos` di `PUT /v2/acts/{id}`, stessa forma letta dal primo actor (livelli PLATINUM e DIAMOND uguali a GOLD). Un aumento dopo il primo cliente pagante richiede 14 giorni di preavviso.
- Fuori dall'API: logo (il campo non è modificabile), variabile segreta della telemetria (il valore lo ha Marco), prova di addebito da un secondo conto.
- Costituzione: nessuna modifica al codice dell'actor; costi registrati in `docs/spese.md`.
