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

## The model

Implied value follows only from the sealed snapshot's own figures: TVL times
0.18, times a growth factor from the seven-day TVL change (clamped to −50%…+150%,
weighted 0.6), times a maturity factor from how long the protocol has run with
no token (0.5 rising to 1.0 over four years), times a breadth factor for how
many chains it runs on (2% per chain, up to five). Protocols whose token
already trades are set aside at their market cap, never ranked; wrapped,
staked and bridged products of tokens that already trade, and exchanges' own
books, are not launches and are ranked by nobody. The board covers the
snapshot's whole 40-protocol watchlist and adds every other rankable pre-token
protocol below the watchlist floor.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

That writes `out/board.json`, `out/data.js`, `out/dashboard/`, `out/screenshots/`
and `out/dossier.json`. Then open `out/dashboard/index.html` in a desktop
browser — no server, no network needed. Click a row for its model breakdown
and farm plan; use the search, category and chain filters, and the Pre-token /
Live token tabs.
