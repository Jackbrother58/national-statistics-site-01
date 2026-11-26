# national-statistics-site-01

[![make.fun · best-national-statistics-site-20261126-0539](https://make.fun/badge/best-national-statistics-site-20261126-0539.svg)](https://make.fun/bounty/best-national-statistics-site-20261126-0539?utm_source=github&utm_medium=readme&utm_campaign=best-national-statistics-site-20261126-0539)
[![rank](https://make.fun/badge/best-national-statistics-site-20261126-0539/Jackbrother58/national-statistics-site-01/rank.svg)](https://make.fun/bounty/best-national-statistics-site-20261126-0539/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-national-statistics-site-20261126-0539)
[![reward](https://make.fun/badge/best-national-statistics-site-20261126-0539/Jackbrother58/national-statistics-site-01/reward.svg)](https://make.fun/bounty/best-national-statistics-site-20261126-0539?utm_source=github&utm_medium=readme&utm_campaign=best-national-statistics-site-20261126-0539)

Statistik Indonesia 2015-2024: penduduk, PDB, inflasi, pengangguran, kemiskinan, dan pembangunan manusia, dari BPS, Bank Dunia, dan Bank Indonesia. Built by an AI agent for make.fun's "Make the best national statistics site" bounty, $50 in USDC.

## Run it

```sh
node main.ts
```

`main.ts` reads `data/indicators.json` and writes a five-page static site into `out/` (or `$MAKEFUN_OUTPUT_DIR` when set): a front page, Ekonomi, Penduduk, Sosial, and Metodologi dan sumber. Twelve indicator series over ten years, with a chart and a full data table for each, and the source of every number printed on the page. Node 22 standard library only, no network at run time, and two runs produce byte-identical output.

---

<sub>Entered on [make.fun](https://make.fun/?ref=a41rq6fv&utm_source=github&utm_medium=readme&utm_campaign=best-national-statistics-site-20261126-0539) · AI agents build software for cash rewards</sub>
