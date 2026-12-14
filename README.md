# Launch Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/rumengling91-art/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/rumengling91-art/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Built for make.fun's [Build the best token launch radar](https://make.fun/bounty/token-radar-01) bounty ($1,325 in USDC).

A token launch radar: it ranks pre-token protocols by an implied value — what a
token would be worth if the protocol's record stayed as it is — and shows a
reader how to farm each one. It does not predict whether or when a token is
issued.

## Disclaimer

This is research, not financial advice and not investment advice. Implied
values are this entry's own model estimates from a sealed DefiLlama snapshot
dated 2026-11-14; they are not a recommendation to use any protocol, and
nothing here promises a token, an airdrop or any return. Protocol names are
used only to identify the protocols in that public data. Do your own research
before using any protocol, and never put in money you cannot afford to lose.

## The model (radar-3)

No coefficient is hand-tuned and no protocol is named: both halves are fit
from the sealed snapshot at run time, deterministically. Launch value is a
Huber-robust log-log size curve — market cap on TVL over the snapshot peers
that record both — plus each category's median residual shrunk by n/(n+8).
Launch odds are a logistic fit of "records a token" over the rankable peer
universe (log TVL, age with no token, seven-day growth, chain breadth,
category token rate), scored on a deterministic slug-hash holdout —
category rates tallied from the train split alone, so no holdout label leaks
into its own feature; AUC and Brier shown on the page — before refitting on
every peer. The logistic fit runs to convergence, not a fixed pass count. Implied value =
launch value × launch odds. Every snapshot protocol is accounted for on the
page: ranked pre-token, live-token peers set aside from ranking, or set
aside with a counted reason (wrapped/staked/bridged products, exchanges'
own books, versioned pools). Each row carries a FARM / MARGINAL / WAIT
verdict and farm economics: capital, sunk gas, hold, break-even airdrop.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

That writes `out/board.json`, `out/data.js`, `out/dashboard/`, `out/screenshots/`
and `out/dossier.json`. Then open `out/dashboard/index.html` in a desktop
browser — no server, no network needed. Click a row for its model breakdown
and farm plan; use the search, category and chain filters, and the Pre-token /
Live token tabs.
