# Run reali sulla piattaforma Apify

Data: 2026-12-21. Actor privato, memoria 1024 MB, scritto da `scripts/real-runs.ts`.

| Run | Domanda | Attesa | Esito | Moduli | Impaginazione | Annunci | Chiamate LLM | Token (in/out) | LLM | Run | Scraper | Durata | Memoria max |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Which ads has Gymshark kept running the longest? | longevity (o explore ordinato per durata) | ✅ | longevity | llm | 60 | 3 | 10330/668 | 0.0014 $ | 0.0005 $ | 0.0000 $ | 7 s | 68 MB |
| 2 | When does Gymshark launch most of its ads during the year? | calendar | ✅ | calendar | llm-repaired | 60 | 3 | 9533/864 | 0.0014 $ | 0.0005 $ | 0.0000 $ | 8 s | 68 MB |
| 3 | Who sees these ads? Age, gender and countries | audience | ✅ | audience | llm | 60 | 3 | 9495/874 | 0.0014 $ | 0.0005 $ | 0.0000 $ | 7 s | 67 MB |
| 4 | Show me the video ads that have been running for at least 60 days | explore con video e almeno 60 giorni (o longevity con 60 giorni) | ✅ | longevity | llm | 60 | 3 | 10431/543 | 0.0013 $ | 0.0006 $ | 0.0000 $ | 8 s | 75 MB |
| 5 | How much does Gymshark spend on these ads? | parte non coperta dichiarata | ✅ | advertisers | llm | 60 | 3 | 9752/685 | 0.0013 $ | 0.0004 $ | 0.0000 $ | 6 s | 69 MB |
| 6 | Quali sconti e offerte promuovono i marchi di materassi? | messaging | ✅ | messaging | llm | 60 | 3 | 12854/970 | 0.0018 $ | 0.0006 $ | 0.0000 $ | 9 s | 79 MB |
| 7 | Chi fa più annunci tra questi concorrenti? | advertisers (o explore per inserzionista) | ✅ | advertisers | llm-corrected | 60 | 4 | 19118/1452 | 0.0026 $ | 0.0007 $ | 0.0000 $ | 11 s | 72 MB |
| 8 | Confronta Eminflex e Permaflex: cosa promettono nei loro annunci? | messaging con i due inserzionisti | ✅ | messaging, advertisers | llm | 60 | 4 | 16533/1066 | 0.0022 $ | 0.0007 $ | 0.0000 $ | 11 s | 78 MB |
| 9 | Quali annunci parlano di "memory" e offrono la spedizione gratuita? | explore con testo e offerta | ❌ | explore | llm | 60 | 3 | 12849/645 | 0.0016 $ | 0.0013 $ | 0.0000 $ | 19 s | 76 MB |
| 10 | Dammi una panoramica completa di questi annunci | almeno tre moduli | ✅ | advertisers, longevity, calendar, messaging, audience | llm-corrected | 60 | 4 | 38527/2918 | 0.0053 $ | 0.0009 $ | 0.0000 $ | 15 s | 70 MB |
| S1 inserzionisti | Which ads keep running the longest, and what do they offer? | run riuscita | SUCCEEDED | longevity, messaging | llm | 20 | 4 | 13451/744 | 0.0019 $ | 0.0016 $ | 0.0001 $ | 24 s | 71 MB |
| S2 parola chiave | nessuna domanda | run riuscita | SUCCEEDED | advertisers, longevity, calendar, messaging, audience | llm-corrected | 40 | 2 | 34324/2991 | 0.0049 $ | 0.0024 $ | 0.0308 $ | 39 s | 190 MB |

- Scelte attese: 9 su 10
- Impaginazioni scritte dall'AI (senza riserva): 10 su 10
- Costo LLM massimo: 0.0053 $ per report
- Costo totale: 0.0686 $
