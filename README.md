# token-launch-radar-v7

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Monitorrusak/token-launch-radar-v7/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Monitorrusak/token-launch-radar-v7/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

**Launch Radar** reads DefiLlama's sealed snapshot and accounts for all 758 protocols exactly once, in six lanes: 198 that record no token are ranked (40 on the watchlist, 20 at or above the floor with an inferred parent, 138 below the floor), 416 whose token already trades are the price comparables (128 with a market cap, 288 without one, grouped by ticker into 96 priced tokens), and 144 are set aside by a stated rule and listed with their reasons (bridges, liquid staking and restaking, exchange products, versioned and wrapped names). All 40 watchlist protocols are on the board. Every row says which lane it is in and why, and names any field it lacks.

An implied value is built from the protocol's own figures:

`implied value = TVL x 7-day carry x multiple x peer launch rate by age`

- **Carry**: TVL carried four weeks at half its 7-day pace (pace capped at ±25%). It stays because it lowers both held-out misses. Unlike the other terms it is not tested against the placebo columns, so its gain is small and not shown to beat noise.
- **Multiple**: a Huber ridge fit of log(market cap / TVL) on the priced tokens. Candidate terms (size curve, category, 7-day growth, months tracked, chain count, products per token) are tried in a fixed order and kept only if both held-out misses fall by more than the best of 20 hashed-noise columns. One survives, the size curve. The held-out miss is x4.1 walk-forward against x5.3 for a flat multiple (x4.4 against x5.3 leave-one-out); the median miss is x2.6 against x4.5 walk-forward. The placebo column is rejected, and the page prints every verdict.
- **Odds**: a ridge logit of which protocols record a token, by months with no token, category and 7-day growth, turned into the chance of a launch in 12 months. Held-out Brier is 0.217 walk-forward against 0.346 for the base rate (0.185 against 0.250 leave-one-out); the AUC is 0.67 walk-forward. A protocol with no `listed_at` is priced at 20 months, about the dated median, and kept out of the fit and out of the scoring, so a missing date never reads as an age. The score is for "has a token now", not for the 12-month event, and the page says that. Odds are halved for a traded sibling name and for an inferred parent.
- **Farm plan**: eleven costed steps per protocol (verify, size, fund, position, points, weekly cadence, holding cost, risk cap, exit trigger in dollars of TVL, claim and sell with slippage and vest drift, verdict) and a dated schedule from the snapshot day. The deposit is capped at 0.25% of the protocol's TVL, and the plan lists the net for six deposits at three drop shares. At the stated scenario ($10,000, 10% of the launch to depositors, 12 months) every row carries the expected drop, fees, holding cost against the T-bill, expected loss, hands-on hours, net dollars and net dollars an hour, and a FARM, MARGINAL or SKIP call whose rule is printed under the board. The exit trigger is credited with 25% of the expected loss; that share is an assumption, because a slow drain or a depeg shows in TVL and a one-block exploit does not, and the board prints how the calls move with it: FARM 0 / 2 / 6 / 22 at 0 / 25 / 50 / 75%.
- **Chance of a net gain**: each plan prices its outcomes exactly, no sampling: whether the token launches, how far the value model's held-out misses land from the guess, and whether the protocol fails (an assumed 50% loss of the deposit). It shows the chance of a net gain, the P10, P50 and P90 and the worst case, with the three risks and what each costs on average. The exit trigger, a half deposit and a six-month hold can be ticked on the detail page (the state rides in the URL) and re-cost the plan. Most calls are SKIP (2 FARM, 30 MARGINAL, 166 SKIP at $10,000; 5 FARM at each protocol's best deposit); the median chance of a net gain is 16% and the highest 35%, so even a FARM call is a positive expectation rather than a likely win.

Each implied value carries a P25-P75 range, the held-out miss of the multiple only. A rank band from 200 seeded refits (P10-P90) sits under every rank, and the 198 rows fall into 13 tie groups: rows whose band cannot be separated from the group head's. The board filters by chain, category, tier, call and quick chips (rising 7 days, under 6 months, odds halved), re-costs every farm at a chosen deposit and drop share, lists the best farms among the rows in view, steps through the detail pages in the order shown, and exports the rows in view as CSV or JSON, steps included.

The model is a set of plain scripts in `dashboard/` that share one scope. `main.ts` runs them in Node to write `board.json`, and the static page runs the same files in the browser on the same snapshot and shows whether its table equals `board.json` row for row, and whether each row's factors multiply to its value. That check proves file, page and code agree; it does not prove the model right, and the page says so. There is no clock and no network, so two runs write the same bytes.

## Run it

```sh
mkdir out && MAKEFUN_OUTPUT_DIR=out node main.ts --input path/to/snapshot.json
```

Open `out/dashboard/index.html` (no network needed). `node tools/shoot.mjs --out out --detail mezo-earn --detail-height 980 --open "table.wf tr:nth-child(3)"` retakes the three screenshots (1440 wide; the detail one 980 px high, with the Multiple row of the value walk opened) with headless Edge or Chrome; run `main.ts` again afterwards so they land in the dossier. `--board` and `--filtered` take a hash such as `"#/ledger?lane=ASIDE"`; under Git Bash on Windows set `MSYS_NO_PATHCONV=1` first, or the shell rewrites a hash that has no query.

- `main.ts`: the entrypoint (Node 22, standard library only): board.json, data.js, dashboard/, screenshots/, dossier.json.
- `dashboard/core.js`: the stated scenario, small maths, ridge fits, held-out tests and the term chooser.
- `dashboard/ledger.js`, `value.js`, `farm.js`: lanes and token families; the multiple and its tests; the farm plans. `model.js` holds the launch odds, prices every protocol and composes the board.
- `dashboard/page.js`, `style.css`, `index.html`: four tabs under the title, each with its own address, and the detail view. **Board** (`#/`): the ranking, the filters and the closest-to-FARM rail. **Ledger** (`#/ledger`): all 758 protocols in one table with lane, reason, category and TVL, lane chips with counts, the shared search; the segmented bar on the cover links to it, one lane per segment (`#/ledger?lane=ASIDE`). **Traded tokens** (`#/traded`): the 96 priced tokens, worst held-out miss first. **Model checks** (`#/model`): the formula, the held-out scores against the flat baseline, the term tests, and the size curve in full. The detail view (`#/p/<slug>`) has the value walk with rows that open to show where a number comes from, the nearest traded tokens linked to the size-curve chart of market cap against TVL, and the farm plan. The filters ride in the address, so they carry across the tabs.
- `lib/gate.ts`: the gate's board rules, checked before anything is written.
- `tools/verify.mjs`: audits a finished build without running the model again (see below).
- `vendor/makefun-board.ts`: make.fun's dossier library, unchanged from the kit.

## Check a build

```sh
MAKEFUN_OUTPUT_DIR=out2 node main.ts --input path/to/snapshot.json
node tools/verify.mjs out --input path/to/snapshot.json --against out2
```

`tools/verify.mjs` reads the folder `main.ts` wrote and prints one pass or FAIL line per check, exiting 1 when any fails:

- the board through the gate's own rules (`lib/gate.ts`), watchlist included when `--input` is given, and the 3 to 12 farm steps of every row;
- `dossier.json` under 1,536 KiB, its dashboard text under the 64 KiB budget, and its three images;
- the dashboard source under this entry's own 64,000-byte ceiling, with the bytes to spare;
- three PNG screenshots, each 1440 wide and 800 to 1440 high, none over 512 KiB;
- with `--against`, the same files and the same bytes as a second run, which is what the grader's two runs must give.

Implied values are this board's own claim from the snapshot, not a forecast that any token will launch, and not financial advice. DefiLlama recording no token is not proof that none exists.

---

<sub>Entered on [make.fun](https://make.fun/?ref=p10r0j8a&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
