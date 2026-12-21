# Feature Specification: Lancio nello Store e promozione

**Data**: 2026-12-21 · **Stato**: approvata (Claude, su delega di Marco del 2026-12-21)

Pubblicare l'actor sullo Store di Apify con prezzi, testi e 7 pagine promozionali, facendo via API tutto ciò che l'API permette. Ciò che resta va in una pagina con le spunte per Marco.

## Storie

- **US1 (P1)** Un cliente trova l'actor sullo Store, capisce cosa fa e quanto costa, lo avvia con l'esempio precompilato e riceve un report.
- **US2 (P1)** Il gestore incassa: due eventi a pagamento, nessun evento automatico, costi della piattaforma a carico del gestore.
- **US3 (P2)** Chi cerca su Google un problema concreto trova una delle 7 pagine di esempio.
- **US4 (P2)** Marco segue una sola pagina con i passi manuali rimasti.

## Requisiti

- **FR-001** Eventi `report` (una volta per run) 0,20/0,20/0,17/0,14 $ e `ad-analyzed` (principale) 0,004/0,004/0,0036/0,0032 $; nessun `apify-actor-start` né `apify-default-dataset-item`; costo massimo minimo per run 0,24 $ (listino raddoppiato prima del lancio: Marco ha chiesto prezzi un po' sostenuti, 2026-12-21).
- **FR-002** Memoria predefinita 1024 MB; esempio di input uguale ai valori precompilati dello schema.
- **FR-003** Testi in inglese: titolo, descrizione (≤ 300 caratteri), titolo SEO (≤ 60), descrizione SEO (140–156), categorie coerenti con gli actor simili.
- **FR-004** La run con l'input precompilato riesce in meno di 5 minuti con dataset non vuoto (prova automatica giornaliera dello Store).
- **FR-005** Pubblicazione solo dopo il merge della 001 e una run riuscita della build pubblicata.
- **FR-006** 7 task pubblici in inglese, ognuno su un problema diverso; ogni ricerca provata con una run riuscita prima di pubblicarla; 3 domande frequenti ciascuno.
- **FR-007** Seconda pianificazione mensile di pulizia della telemetria per il prefisso di questo actor.
- **FR-008** Script ripetibile: rilanciarlo non crea doppioni.
- **FR-009** Pagina con le spunte per i passi manuali (logo, telemetria, prova di addebito, controlli).

## Criteri di successo

- L'actor risulta pubblico e i prezzi letti dall'API sono quelli di `scripts/pricing/prices.ts`.
- I 7 task risultano pubblici.
- Spesa totale del progetto sotto 5 $.
