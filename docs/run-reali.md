# Run reali sulla piattaforma Apify

Data: 2026-12-21. Actor privato, memoria 1024 MB, scritto da `scripts/real-runs.ts`.

| Run | Domanda | Attesa | Esito | Moduli | Impaginazione | Annunci | Chiamate LLM | Token (in/out) | LLM | Run | Scraper | Durata | Memoria max |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Which ads has Gymshark kept running the longest? | longevity (o explore ordinato per durata) | ✅ | longevity | llm | 60 | 3 | 10423/610 | 0.0013 $ | 0.0005 $ | 0.0000 $ | 8 s | 69 MB |
| 2 | When does Gymshark launch most of its ads during the year? | calendar | ✅ | calendar | llm-repaired | 60 | 3 | 9623/657 | 0.0013 $ | 0.0005 $ | 0.0000 $ | 6 s | 76 MB |
| 3 | Who sees these ads? Age, gender and countries | audience | ✅ | audience | llm | 60 | 3 | 9591/1113 | 0.0015 $ | 0.0005 $ | 0.0000 $ | 7 s | 76 MB |
| 4 | Show me the video ads that have been running for at least 60 days | explore con video e almeno 60 giorni | ✅ | explore | llm | 60 | 3 | 10763/594 | 0.0014 $ | 0.0003 $ | 0.0000 $ | 5 s | 67 MB |
| 5 | How much does Gymshark spend on these ads? | parte non coperta dichiarata | ✅ | advertisers | llm | 60 | 3 | 9869/672 | 0.0013 $ | 0.0004 $ | 0.0000 $ | 6 s | 74 MB |
| 6 | Quali sconti e offerte promuovono i marchi di materassi? | messaging | ✅ | messaging | llm | 60 | 3 | 13000/1151 | 0.0019 $ | 0.0005 $ | 0.0000 $ | 7 s | 68 MB |
| 7 | Chi fa più annunci tra questi concorrenti? | advertisers (o explore per inserzionista) | ✅ | advertisers | llm-repaired | 60 | 3 | 11513/670 | 0.0015 $ | 0.0005 $ | 0.0000 $ | 7 s | 75 MB |
| 8 | Confronta Eminflex e Permaflex: cosa promettono nei loro annunci? | messaging con i due inserzionisti | ✅ | messaging, advertisers | llm | 60 | 4 | 16643/1248 | 0.0023 $ | 0.0005 $ | 0.0000 $ | 7 s | 76 MB |
| 9 | Quali annunci parlano di "memory" e offrono la spedizione gratuita? | explore con testo e offerta | ✅ | explore | llm | 60 | 3 | 12493/666 | 0.0016 $ | 0.0005 $ | 0.0000 $ | 7 s | 68 MB |
| 10 | Dammi una panoramica completa di questi annunci | almeno tre moduli | ✅ | advertisers, longevity, calendar, messaging | llm-repaired | 60 | 6 | 28329/1847 | 0.0038 $ | 0.0008 $ | 0.0000 $ | 12 s | 77 MB |
| S1 inserzionisti | Which ads keep running the longest, and what do they offer? | run riuscita | SUCCEEDED | longevity, messaging | llm | 20 | 4 | 15162/813 | 0.0019 $ | 0.0016 $ | 0.0158 $ | 25 s | 65 MB |
| S2 parola chiave | nessuna domanda | run riuscita | SUCCEEDED | advertisers, longevity, calendar, messaging, audience | llm-corrected | 40 | 2 | 33956/2815 | 0.0048 $ | 0.0019 $ | 0.0308 $ | 30 s | 72 MB |

- Scelte attese: 10 su 10
- Impaginazioni scritte dall'AI (senza riserva): 10 su 10
- Costo LLM massimo: 0.0048 $ per report
- Costo totale: 0.0798 $
