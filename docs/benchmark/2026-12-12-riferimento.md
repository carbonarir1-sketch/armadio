# Atelier Benchmark — 2026-12-12

Armadi sintetici da 20/40/60 capi × semi 11, 22, 33 · 20 scenari (5 meteo × 4 look) · 4 sessioni da 5 outfit consecutivi.

| Motore | Outfit | Violazioni vincoli | Diversità top-5 | Quasi doppioni | Copertura armadio | ms/outfit | Eleganza sport/casual/smart/eleg. | Segnali vecchie regole |
|---|---|---|---|---|---|---|---|---|
| Motore v1 (congelato, 12/12/2026) | 3600 | 0% | 0.745 | 2% | 97.1% | 4.29 | 1.43 / 1.84 / 2.48 / 3.15 | 0.4% |
| Motore attuale (src/lib/outfit.ts) | 3600 | 0% | 0.745 | 2% | 97.1% | 4.2 | 1.43 / 1.84 / 2.48 / 3.15 | 0.4% |

**Violazioni per tipo**
- **Motore v1 (congelato, 12/12/2026)**: nessuna
- **Motore attuale (src/lib/outfit.ts)**: nessuna

_Le metriche misurano vincoli, varietà e velocità. La bellezza si misura solo con i confronti alla cieca nell'app._
