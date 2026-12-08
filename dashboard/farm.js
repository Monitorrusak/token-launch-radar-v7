/* Farm plan: steps in dollars, hours and dates; the call at the deposit and at the best tier. */
const FARM_PER_HOUR = 10, FARM_COVER = 1.25, FARM_CAP = .0025, FARM_VEST = .1, FARM_TIERS = [1e3, 2.5e3, 5e3, 1e4, 2.5e4, 5e4], FARM_SHARES = [.05, .1, .15],
	FARM_RISK = {tvl: [[1e8, .003], [2e7, .006], [0, .012]], young: [6, .005], fall: [-15, .005]}, // yearly loss by TVL, +young (months), +weekly fall (%)
	FARM_TRIGGER = .25, FARM_CREDITS = [0, FARM_TRIGGER, .5, .75], // share of the expected loss the exit trigger avoids (assumed)
	FARM_SEVERITY = .5, FARM_DEFAULT = {trigger: 1}, // a failure costs half the deposit (assumed)
	farmCall = (net, perHour, cover, chg) => net > 0 && perHour >= FARM_PER_HOUR && cover >= FARM_COVER && chg > -20 ? 'FARM' : net > 0 ? 'MARGINAL' : 'SKIP',
	GAS = {Ethereum: 4, Bitcoin: 2.5, Tron: 1.2, Avalanche: .1, Binance: .08}, // $ a transaction, house estimate; $0.03 elsewhere
	FARM_PAID = new Set('Ethereum,Solana,Arbitrum,Optimism,Base,Avalanche,Polygon,Binance,Tron,TON,Sui,Aptos,Near,Bitcoin,Stellar,Sei,Hyperliquid L1'.split(',')), // exchanges pay USDC out here (assumed)
	FARM_KINDS = [
	[/^Lending/, "supply USDC to {n}'s biggest market, borrow 30% (health factor over 2.5)", 3, 25, .003, 'borrow spread', 'oracle bad debt'],
	[/CDP/, "lock collateral in {n}, mint under 40% of the limit, save it in the pool, repay at exit", 4, 30, .003, 'stability fees', 'a depeg'],
	[/Dex|Liquidity Man|Launchpad/, "add liquidity to {n}'s deepest stable pair, swap through it twice", 3, 20, .005, 'slippage and impermanent loss', 'a pool exploit'],
	[/Derivatives|Options|Prediction|OTC/, 'post USDC margin on {n}, two small orders a week in its deepest market, 2x or less', 3, 25, .005, 'trading fees', 'liquidation or oracle failure', 1],
	[/RWA|CeDeFi/, "finish {n}'s KYC, subscribe the minimum to its flagship fund", 2, 45, .002, 'fund fees', 'an issuer or redemption gate'],
	[/taking|Collateral M|Governance|Insurance|BTC/, 'deposit the accepted asset into {n}, delegate to one operator', 2, 20, .002, 'operator fees', 'slashing or an unbonding queue'],
	[/^Chain$|Privacy|Payments|Card|Cross Chain/, 'fund a {n} wallet (bridge in if needed), use five of its apps or rails once each', 5, 35, .005, 'bridge fees', 'a bridge exploit or frozen account', 1],
	[/^/, "put USDC in {n}'s largest vault after reading its risk report", 2, 15, .002, 'vault fees', 'a strategy loss or withdrawal queue'],
];
const hours = min => min >= 90 ? (min / 60).toFixed(1) + ' h' : round(min) + ' min';

function costFarm(p, v0, sc0, mit = FARM_DEFAULT, deep = 1) {
	const credit = mit.trigger ? FARM_TRIGGER : 0, sc = {...sc0, ...(mit.half && {deposit: sc0.deposit / 2}), ...(mit.short && {months: 6})}, v = mit.short ? {...v0, odds: v0.odds6} : v0,
		none = deep ? costFarm(p, v0, sc0, {}, 0).farm : null, mark = f => ({call: f.call, net_usd: f.net_usd, chance: f.chance, p10: f.p10, p50: f.p50, p90: f.p90, worst: f.worst}),
		u = usd, P = (x, d = 1) => (x * 100).toFixed(d) + '%', S = x => (x < 0 ? '' : '+') + u(x), R = x => round(x, 2), dep = sc.deposit, chg = p.change_7d ?? 0, months = v.peer.months, young = months !== null && months < FARM_RISK.young[0], falling = chg <= FARM_RISK.fall[0],
		chains = p.chains.length ? p.chains : ['Ethereum'], gasOf = c => GAS[c] ?? .03, weeks = round(sc.months * 4.345), t0 = Date.parse(sc.asOf),
		chain = [...chains].sort((a, b) => FARM_PAID.has(b) - FARM_PAID.has(a) || gasOf(a) - gasOf(b) || (a < b ? -1 : 1))[0], gas = gasOf(chain), bridged = !FARM_PAID.has(chain),
		[, action, txs, actMin, drag, dragWhat, failure, idle] = FARM_KINDS.find(([re]) => re.test(p.category || '')), rate = FARM_RISK.tvl.find(([t]) => p.tvl_usd >= t)[1] + (young ? FARM_RISK.young[1] : 0) + (falling ? FARM_RISK.fall[1] : 0),
		weekly = rate > .008 ? 5 : 3, fundMin = bridged ? 35 : 20, cadMin = weeks * weekly + sc.months * 6 + 20, handsOn = (65 + fundMin + actMin + cadMin) / 60, wd = chain === 'Ethereum' ? 3 : 1,
		fund = wd + gas + (bridged ? 3.5 : 0), position = gas * txs, cadence = gas * sc.months, exit = gas * 2, fees = fund + position + cadence + exit, cap = round(FARM_CAP * p.tvl_usd);
	// the net's exact spread, no sampling: launch or not × each held-out value miss × protocol failure
	const spread = (d, slice, hold) => {
		const q = min(1, rate * sc.months / 12 / FARM_SEVERITY), lost = FARM_SEVERITY * d * (1 - credit), fixed = fees + hold, atoms = [];
		for (const [fail, w] of [[0, 1 - q], [1, q]]) {atoms.push([-fixed - fail * lost, (1 - v.odds) * w, 0, fail]); for (const e of sc.eps) atoms.push([slice * exp(e) - fixed - fail * lost, v.odds * w / sc.eps.length, 1, fail])}
		atoms.sort((a, b) => a[0] - b[0]);
		const event = f => {const s = atoms.filter(f), w = sum(s.map(a => a[1])); return {chance: w, impact: w ? sum(s.map(a => a[0] * a[1])) / w : 0}}, at = x => {let c = 0; return atoms.find(a => (c += a[1]) >= x)[0]};
		return {chance: event(a => a[0] > 0).chance, p10: at(.1), p50: at(.5), p90: at(.9), worst: atoms[0][0],
			risks: [['No drop', event(a => !a[3] && !a[2])], ['Launches, value falls short', event(a => !a[3] && a[2] && a[0] <= 0)], [`Protocol fails (assumed ${P(FARM_SEVERITY, 0)} loss)`, event(a => a[3])]]};
	};
	const econ = (d, s, wide) => {
		const gross = d / v.tvl4w * v.launchValue * s, slip = min(.3, 4 * d * s / v.tvl4w), slice = max(0, gross * (1 - slip) * (1 - FARM_VEST) - 2 * gas), hold = d * (drag + (idle ? sc.billRate : 0)) * sc.months / 12,
			raw = d * rate * sc.months / 12, risk = raw * (1 - credit), drop = slice * v.odds, costs = fees + hold + risk, net = drop - costs, perHour = net / handsOn, breakeven = costs / max(slice, 1e-9), cover = v.odds / breakeven;
		return {deposit: d, gross, slip, slice, hold, raw, risk, drop, net, perHour, breakeven, cover, sp: wide && spread(d, slice, hold), call: farmCall(net, perHour, cover, chg)};
	};
	const tiers = FARM_TIERS.map(d => econ(d, sc.share, 1)), best = tiers.filter(t => t.deposit <= max(cap, FARM_TIERS[0])).reduce((b, t) => t.perHour > b.perHour ? t : b), grid = FARM_TIERS.map(d => FARM_SHARES.map(s => round(econ(d, s).net))),
		{gross, slip, slice, hold, raw, risk, drop, net, perHour, breakeven, cover, call, sp} = econ(dep, sc.share, 1), be = min(breakeven, 9.99), chance = sp.chance,
		credits = FARM_CREDITS.map(c => {const k = fees + hold + raw * (1 - c), n = drop - k; return farmCall(n, n / handsOn, drop / k, chg)}), odds = P(v.odds), first = (8 - new Date(t0).getUTCDay()) % 7 || 7, day = n => new Date(t0 + (first + n) * 864e5).toISOString().slice(0, 10),
		end = round(sc.months * 30.44), mid = round(end / 2), floorShare = falling ? .75 : .6, floor = u(round(p.tvl_usd * floorShare)),
		why = net > 0 ? '' : drop <= hold + risk ? ` The drop, ${P(drop / dep, 2)} of the deposit, is under holding plus loss, ${P((hold + risk) / dep, 2)}, at any size.` : ` Fees of ${u(fees)} exceed the drop here.`,
		rows = [
		['Verify', 0, 15, 0, day(0), 'Day 1', `DefiLlama, the site and X: no token, no claim page${v.twin ? `; name starts like traded token ${v.twin.key}, odds halved` : v.parent ? '; parent token inferred, odds halved' : ''}`],
		['Size', 0, 5, 0, day(0), 'Day 1', `${u(dep)} = ${(dep / v.tvl4w * 1e6).toFixed(0)} ppm of TVL; cap ${u(cap)}${dep > cap ? ', exceeded' : ''}`, `${u(v.tvl4w)} projected TVL; the cap is ${P(FARM_CAP, 2)} of TVL`],
		['Fund', fund, fundMin, bridged ? 2 : 1, day(0), 'Day 1', `exchange → ${bridged ? 'Base → ' : ''}${chain}, test transaction, gas buffer`, `${u(wd)} withdrawal${bridged ? `, ${u(3.5)} bridge to ${chain}` : chains.length > 1 ? `, cheapest of ${chains.length} chains` : ''}; one ${u(gas)} test transaction`],
		['Position', position, actMin, txs, day(0), 'Day 1', action.replace('{n}', p.name)],
		['Points', 0, 10, 0, day(0), 'Day 1', 'check for a points page, note the end date'],
		['Weekly cadence', cadence, cadMin, sc.months, day(7), `Wk 1–${weeks}`, `${weekly}-min TVL check vs ${floor} floor; compound monthly`, `claim or compound every 30 days (${u(gas)} each)`],
		['Expected holding & loss', hold + risk, 5, 0, day(0), `Month 1–${sc.months}`, `${dragWhat} ${P(drag)}/yr${idle ? `, T-bill ${P(sc.billRate, 0)}` : ''}; loss ${P(rate)}/yr, cap ${u(dep)}`, `failure: ${failure}${young ? '; under 6 months old' : ''}${falling ? '; falling' : ''}`],
		['Exit trigger', exit, 15, 2, day(mid), `Month ${sc.months / 2}`, `out if TVL < ${floor} or a week < -25%`, `midpoint review${credit ? `; credits ${P(credit, 0)} of the loss` : ''}`],
		['Claim and sell', 0, 15, 2, 'launch + ~3 months', 'Launch +3 mo', 'claim on day one, sell as it vests', `sale net of ${u(2 * gas)} gas, ${P(slip, 2)} slippage and ${P(FARM_VEST, 0)} vest drift: ${u(slice)} of ${u(gross)}`],
	], T = i => sum(rows.map(r => r[i]));
	const steps = [...rows, ['Total', T(1), T(2), T(3), day(end), `Month ${sc.months}`, `cash ${u(fees)} · expected ${u(hold + risk)}`, `${call} ${S(net)}: ${be > 1 ? "can't break even at any odds" : 'breakeven odds ' + P(be)}, the model has ${odds} (${cover.toFixed(2)}x; FARM needs ${u(FARM_PER_HOUR)} an hour and ${FARM_COVER}x).${why}`]]
		.map(([name, cost, min, tx, when, rel, text, tip = '']) => ({name, when, rel, cost: R(cost), min: round(min, 1), tx, text, tip}));
	return {farm: {chain, drop_usd: R(drop), fees_usd: R(fees), hold_usd: R(hold), risk_usd: R(risk), hands_on_hours: R(handsOn), net_usd: R(net), net_per_hour: R(perHour), breakeven_odds: round(be, 4), call, call_by_credit: credits,
		deposit_usd: dep, months: sc.months, chance: round(chance, 4), p10: R(sp.p10), p50: R(sp.p50), p90: R(sp.p90), worst: R(sp.worst), risks: sp.risks.map(([what, e]) => ({what, chance: round(e.chance, 4), impact: R(e.impact)})),
		mit: deep ? {none: mark(none)} : null,
		best_deposit: best.deposit, best: {call: best.call, net_usd: R(best.net)},
		tiers: tiers.map(t => ({chance: round(t.sp.chance, 4)})), net_grid: grid,
		steps}, farm_steps: steps.map(x => `${x.name} · ${x.when} · ${u(x.cost)} · ${hours(x.min)} hands-on · ${x.tx} tx: ${[x.text, x.tip].filter(Boolean).join('; ')}`)};
}

const farmRow = (r, run, sc, mit) => costFarm(r.p, r, {...sc, asOf: run.asOf, eps: run.V.test.misses}, mit);
function farmSection(rows) {
	const count = of => {const c = {FARM: 0, MARGINAL: 0, SKIP: 0}; for (const r of rows) c[of(r)]++; return c};
	return {calls: count(r => r.farm.call), best_calls: count(r => r.farm.best.call), credits: FARM_CREDITS.map((c, i) => ({credit: c, ...count(r => r.farm.call_by_credit[i])})), trigger: FARM_TRIGGER,
		tiers: FARM_TIERS, shares: FARM_SHARES, cover_min: FARM_COVER};
}
