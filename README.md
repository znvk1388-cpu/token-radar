# token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/znvk1388-cpu/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/znvk1388-cpu/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar: it reads one sealed DefiLlama snapshot of 758 protocols and ranks the ones that record no token yet by an implied launch value — TVL × a per-category multiple × a clamped 7-day growth factor × a maturity factor that rises the longer a protocol has run tokenless. Protocols that already record a token are set aside as a live comparison set, and wrapped, staked, bridged or versioned products are excluded so nothing is double-counted. The board covers all 40 watchlist protocols plus 157 early finds below the $50M floor (197 rows), each with a concrete, per-protocol farm plan (position sizes, gas budgets, holding periods) generated from its category, chains and TVL. The dashboard is a static offline page — sortable, filterable by category/chain/size/watchlist, with a per-protocol detail view that shows the model's arithmetic for every row.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to>/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=3vegxx22&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
