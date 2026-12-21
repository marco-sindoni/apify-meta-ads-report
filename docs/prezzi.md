# Prezzi

Listino e conti per l'actor. La tabella è generata da `scripts/pricing/prices.ts` con `npx tsx scripts/pricing/build-tables.ts`: non modificarla a mano.

- Il cliente paga i nostri due eventi (`report` e `ad-analyzed`), lo scraper della Ad Library sul suo account e l'AI tramite l'actor OpenRouter di Apify (10 volte più cara sul piano gratuito).
- A noi resta l'80% degli eventi meno i costi di piattaforma della run. Dagli utenti del piano gratuito non arriva ricavo, ma nemmeno costi.
- Lo scraper può restituire fino a 30 annunci in più del limite per ogni pagina: li paga il cliente, noi non li addebitiamo.

<!-- pricing:start -->

Listino approvato il 2026-12-21; prezzi dello scraper letti il 2026-12-21.

| Livello | `report` | `ad-analyzed` | Scraper per annuncio |
| ------- | -------- | ------------- | -------------------- |
| FREE    | 0,10 $   | 0,0020 $      | 0,00075 $            |
| BRONZE  | 0,10 $   | 0,0020 $      | 0,00075 $            |
| SILVER  | 0,08 $   | 0,0018 $      | 0,00075 $            |
| GOLD    | 0,06 $   | 0,0016 $      | 0,00075 $            |

| Livello | Annunci | Eventi  | Scraper | LLM     | Totale cliente (ricerca) | Totale cliente (dataset) | Netto gestore (ricerca) | Netto gestore (dataset) |
| ------- | ------- | ------- | ------- | ------- | ------------------------ | ------------------------ | ----------------------- | ----------------------- |
| FREE    | 20      | 0,140 $ | 0,038 $ | 0,054 $ | 0,232 $                  | 0,194 $                  | — (piano gratuito)      | — (piano gratuito)      |
| FREE    | 100     | 0,300 $ | 0,098 $ | 0,054 $ | 0,452 $                  | 0,354 $                  | — (piano gratuito)      | — (piano gratuito)      |
| FREE    | 500     | 1,100 $ | 0,398 $ | 0,054 $ | 1,552 $                  | 1,154 $                  | — (piano gratuito)      | — (piano gratuito)      |
| BRONZE  | 20      | 0,140 $ | 0,038 $ | 0,005 $ | 0,183 $                  | 0,145 $                  | 0,109 $                 | 0,111 $                 |
| BRONZE  | 100     | 0,300 $ | 0,098 $ | 0,005 $ | 0,403 $                  | 0,305 $                  | 0,237 $                 | 0,239 $                 |
| BRONZE  | 500     | 1,100 $ | 0,398 $ | 0,005 $ | 1,503 $                  | 1,105 $                  | 0,877 $                 | 0,879 $                 |
| SILVER  | 20      | 0,116 $ | 0,038 $ | 0,005 $ | 0,159 $                  | 0,121 $                  | 0,090 $                 | 0,091 $                 |
| SILVER  | 100     | 0,260 $ | 0,098 $ | 0,005 $ | 0,363 $                  | 0,265 $                  | 0,205 $                 | 0,207 $                 |
| SILVER  | 500     | 0,980 $ | 0,398 $ | 0,005 $ | 1,383 $                  | 0,985 $                  | 0,781 $                 | 0,783 $                 |
| GOLD    | 20      | 0,092 $ | 0,038 $ | 0,005 $ | 0,135 $                  | 0,097 $                  | 0,071 $                 | 0,072 $                 |
| GOLD    | 100     | 0,220 $ | 0,098 $ | 0,005 $ | 0,323 $                  | 0,225 $                  | 0,173 $                 | 0,175 $                 |
| GOLD    | 500     | 0,860 $ | 0,398 $ | 0,005 $ | 1,263 $                  | 0,865 $                  | 0,685 $                 | 0,687 $                 |

<!-- pricing:end -->
