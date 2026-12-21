# Prezzi

Listino e conti per l'actor. La tabella è generata da `scripts/pricing/prices.ts` con `npx tsx scripts/pricing/build-tables.ts`: non modificarla a mano.

- Il cliente paga i nostri due eventi (`report` e `ad-analyzed`), lo scraper della Ad Library sul suo account e l'AI tramite l'actor OpenRouter di Apify (10 volte più cara sul piano gratuito).
- A noi resta l'80% degli eventi meno i costi di piattaforma della run. Dagli utenti del piano gratuito non arriva ricavo, ma nemmeno costi.
- Lo scraper può restituire fino a 30 annunci in più del limite per ogni pagina: li paga il cliente, noi non li addebitiamo.

<!-- pricing:start -->

Listino approvato il 2026-12-21; prezzi dello scraper letti il 2026-12-21.

| Livello | `report` | `ad-analyzed` | Scraper per annuncio |
| ------- | -------- | ------------- | -------------------- |
| FREE    | 0,20 $   | 0,0040 $      | 0,00075 $            |
| BRONZE  | 0,20 $   | 0,0040 $      | 0,00075 $            |
| SILVER  | 0,17 $   | 0,0036 $      | 0,00075 $            |
| GOLD    | 0,14 $   | 0,0032 $      | 0,00075 $            |

| Livello | Annunci | Eventi  | Scraper | LLM     | Totale cliente (ricerca) | Totale cliente (dataset) | Netto gestore (ricerca) | Netto gestore (dataset) |
| ------- | ------- | ------- | ------- | ------- | ------------------------ | ------------------------ | ----------------------- | ----------------------- |
| FREE    | 20      | 0,280 $ | 0,038 $ | 0,054 $ | 0,372 $                  | 0,334 $                  | — (piano gratuito)      | — (piano gratuito)      |
| FREE    | 100     | 0,600 $ | 0,098 $ | 0,054 $ | 0,752 $                  | 0,654 $                  | — (piano gratuito)      | — (piano gratuito)      |
| FREE    | 500     | 2,200 $ | 0,398 $ | 0,054 $ | 2,652 $                  | 2,254 $                  | — (piano gratuito)      | — (piano gratuito)      |
| BRONZE  | 20      | 0,280 $ | 0,038 $ | 0,005 $ | 0,323 $                  | 0,285 $                  | 0,221 $                 | 0,223 $                 |
| BRONZE  | 100     | 0,600 $ | 0,098 $ | 0,005 $ | 0,703 $                  | 0,605 $                  | 0,477 $                 | 0,479 $                 |
| BRONZE  | 500     | 2,200 $ | 0,398 $ | 0,005 $ | 2,603 $                  | 2,205 $                  | 1,757 $                 | 1,759 $                 |
| SILVER  | 20      | 0,242 $ | 0,038 $ | 0,005 $ | 0,285 $                  | 0,247 $                  | 0,191 $                 | 0,192 $                 |
| SILVER  | 100     | 0,530 $ | 0,098 $ | 0,005 $ | 0,633 $                  | 0,535 $                  | 0,421 $                 | 0,423 $                 |
| SILVER  | 500     | 1,970 $ | 0,398 $ | 0,005 $ | 2,373 $                  | 1,975 $                  | 1,573 $                 | 1,575 $                 |
| GOLD    | 20      | 0,204 $ | 0,038 $ | 0,005 $ | 0,247 $                  | 0,209 $                  | 0,161 $                 | 0,162 $                 |
| GOLD    | 100     | 0,460 $ | 0,098 $ | 0,005 $ | 0,563 $                  | 0,465 $                  | 0,365 $                 | 0,367 $                 |
| GOLD    | 500     | 1,740 $ | 0,398 $ | 0,005 $ | 2,143 $                  | 1,745 $                  | 1,389 $                 | 1,391 $                 |

<!-- pricing:end -->
