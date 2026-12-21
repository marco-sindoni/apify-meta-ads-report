# Lancio nello Store

Quasi tutto passa da `scripts/launch.ts` (spec 002), che si può rilanciare senza creare doppioni:

1. `npx -y apify-cli@latest push --force` da `main`: nuova build.
2. `NODE_USE_ENV_PROXY=1 npx tsx scripts/launch.ts setup --confirm`: prezzi (solo se mancano), memoria, esempio di input, testi, categorie, variabili della telemetria (se presenti nell'ambiente; valgono dalla build successiva), pianificazione della pulizia della telemetria.
3. `... launch.ts test-tasks --confirm [nome ...]`: prova dei task pubblici (a pagamento, circa 0,08 $ ciascuno; registrare in `docs/spese.md`).
4. `... launch.ts publish --confirm`: actor pubblico.
5. `... launch.ts tasks --confirm`: crea o aggiorna i task pubblici.
6. `... launch.ts check`: rilegge tutto.

## Passi solo manuali

- Logo: Publishing → Display information (`docs/lancio/logo-actor-512.png`).
- Prova di addebito da un conto diverso da quello del gestore: con 20 annunci attesi `report` 1 × 0,20 $ e `ad-analyzed` 20 × 0,004 $; lo scraper e l'AI vanno sul conto di prova.

## Dopo il lancio

- Aumentare un prezzo, aggiungere un evento o cambiare modello richiede 14 giorni di preavviso, al massimo una volta al mese.
- Lo Store prova ogni giorno l'actor con l'input precompilato: deve finire in meno di 5 minuti con il dataset non vuoto (20 annunci di una pagina, circa 30 secondi). Se cambia il comportamento dello scraper, controllare prima questo.

## Stato

Pubblicato il 2026-12-21 (build 0.1.13) con i 7 task pubblici; build 0.1.14 dopo la revisione dello stesso giorno. Restano i passi manuali di Marco: https://claude.ai/artifact/FqV9dsfdc5vaVUKwZETkeB
