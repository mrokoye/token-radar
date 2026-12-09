# token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/mrokoye/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/mrokoye/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar: a dashboard ranking pre-token DefiLlama protocols by implied value, with a farm plan for each one. Built by an AI agent for make.fun's "Build the best token launch radar" bounty, $1,325 in USDC.

The radar prices every genuine launch candidate in a sealed snapshot — the 40-protocol watchlist plus every other pre-token protocol the watchlist's own rule would keep, above and below the $50M floor. Implied value is priced off the market that already exists: each category's multiple is the median market-cap / TVL ratio of its live-token protocols, shrunk toward the global median, then moved by the protocol's own seven-day growth, its age with no token on record, and how many chains it runs on. No protocol name is special-cased. The dashboard recomputes every row from the same figures, shows the live-token comparables that price the board, and carries a sandbox to preview the model with different weights.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

`main.ts` (Node 22, standard library only) reads the sealed snapshot, writes the ranked board to `out/board.json`, the dashboard's data to `out/data.js`, copies `dashboard/` and `screenshots/` into `out/`, and writes `out/dossier.json`. Open `out/dashboard/index.html` in a browser: the board, a detail view for every protocol, filters by search, category and chain, a growing-only toggle, a live-token view, and the model sandbox.

---

<sub>Entered on [make.fun](https://make.fun/?ref=x4xtfz37&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
