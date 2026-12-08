/* Value model: log(market cap / TVL) of traded families; miss = exp(mean |ln(market cap / fit)|), held out two ways (cv, wf).
	 A term stays only if both misses beat the best of PLACEBOS noise columns; the carry stays if both fall. */
const PLACEBOS = 20;

const monthsLog = f => Math.log1p(f.months ?? UNDATED_MONTHS),
	COMMON_TERMS = {
	size: {key: 'size', label: 'Size curve (log TVL)', columns: f => [log(f.tvl) - log(1e8)]},
	category: {key: 'category', label: 'Category (ridge)', byCategory: true},
	growth: {key: 'growth', label: '7-day TVL growth', columns: f => [clamp(f.growth, -30, 30) / 10]},
};
const VALUE_TERMS = [
	...Object.values(COMMON_TERMS),
	{key: 'age', label: 'Months tracked', columns: f => [monthsLog(f)]},
	{key: 'chains', label: 'Chain count', columns: f => [log(max(1, f.chains))]},
	{key: 'breadth', label: 'Products per token', columns: f => [log(f.members)]},
];
// Placebo column: the family key hashed (FNV-1a) into a seeded stream.
const valueNoise = salt => ({key: 'noise', label: 'Placebo (hashed key)', columns: f => [seeded([...(f.key || '')].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), salt))() - 0.5]}),
	valueTarget = f => log(f.mcap) - log(f.tvl),
	fitValue = (items, terms, cats) => {const d = designFor(terms, cats); return {d, b: fitHuberRidge(items.map(d.row), items.map(valueTarget), d.penalty)}};
// Carry: TVL four weeks on at half its 7-day pace (clamped to +-25%).
const valueCarried = f => ({...f, tvl: f.tvl * (1 + (clamp(f.growth, -25, 25) / 100) * 0.5) ** 4}),
	valueMiss = (fit, f) => valueTarget(f) - dot(fit.d.row(f), fit.b),
	valueGain = (a, b) => [a.cv - b.cv, a.wf - b.wf],
	valueX = x => round(exp(x), 3), valueKeys = run => run.kept.map(t => t.key);

function valueChoose(fams, cats) {
	let kept = [], nz = null;
	const test = (t, f = fams) => heldOut(f, f.length, tr => fitValue(tr, t, cats), valueMiss, abs), flat = test([]),
		table = [termVerdict('flat', null, true, flat, exp)]; let now = flat,
		noise = () => {if (!nz) {const g = Array.from({length: PLACEBOS}, (_, j) => valueGain(now, test([...kept, valueNoise(j)]))); nz = [0, 1].map(i => max(...g.map(x => x[i])))} return nz},
		step = (key, label, trial, plain) => {const gain = valueGain(now, trial), ok = gain.every(g => g > 0) && (plain || gain.every((g, i) => g > noise()[i]));
		table.push(termVerdict(key, label, ok, trial, exp)); return ok};
	for (const t of [...VALUE_TERMS, valueNoise(-1)]) {const trial = test([...kept, t]); if (step(t.key, t.label, trial)) {kept = [...kept, t]; now = trial; nz = null}}
	const carryRun = test(kept, fams.map(valueCarried));
	return {kept, table, final: now, flat, carryRun, useCarry: step('carry', '4-week TVL carry', carryRun, true)};
}
function valueSelect(fams, cats) {
	const run = valueChoose(fams, cats), carry = run.useCarry ? valueCarried : f => f, training = fams.map(carry);
	return {run, fit: fitValue(training, run.kept, cats), carry, training, test: run.useCarry ? run.carryRun : run.final};
}
const valueScore = m => {const a = m.map(abs); return {miss: valueX(mean(a)), median: valueX(quantile(a, 0.5))}};

function valueStage(comps) {
	const cats = [...new Set(comps.map(f => f.category))].sort(), S = valueSelect(comps, cats), T = S.test, R = S.run, band = (a, b) => [a, b].map(q => quantile(T.misses, q)),
		inside = ([lo, hi]) => T.wfMisses.filter(m => m >= lo && m <= hi).length / T.wfMisses.length,
		tv = S.training.map(f => f.tvl),
		scores = {model_cv: valueScore(T.misses), flat_cv: valueScore(R.flat.misses), model_wf: valueScore(T.wfMisses), flat_wf: valueScore(R.flat.wfMisses)};
	return {...S, cats, comps, scores, span: [min(...tv), max(...tv)], missQ: band(0.25, 0.75), inBand: inside(band(0.25, 0.75))};
}
function valueRefit(V, resample) {const vf = fitValue(resample(V.training), V.run.kept, V.cats); return r => exp(dot(vf.d.row(r.g), vf.b))}
function valuePrice(V, peer) {const g = V.carry(peer); return {tvl4w: g.tvl, g, multiple: exp(dot(V.fit.d.row(g), V.fit.b))}}

const valueRow = (r, {V}) => {
	const [lo, hi] = V.missQ, [from, to] = V.span, at = (q, odds = 1) => max(1, round(r.launchValue * exp(q) * odds));
	return {tvl_carried_usd: round(r.tvl4w), multiple: round(r.multiple, 4), launch_value_usd: round(r.launchValue),
		launch_p25_usd: at(lo), launch_p75_usd: at(hi), implied_p25_usd: at(lo, r.odds), implied_p75_usd: at(hi, r.odds),
		extrapolated: r.tvl4w < from || r.tvl4w > to, value_factors: factorParts(V.fit, r.g)};
};
function valueSection({V}) {
	const R = V.run, S = V.scores, F = V.fit, table = R.table;
	return {kept: valueKeys(R), families: V.comps.length, table, miss_cv: S.model_cv.miss, miss_wf: S.model_wf.miss, flat_wf: S.flat_wf.miss, in_band: round(V.inBand, 3), scores: S,
		placebo: {draws: PLACEBOS, noise: table.find(t => t.key === 'noise')},
		carry: {used: R.useCarry},
		peers: V.comps.map(({key, name, category, tvl, mcap}, i) => {const g = V.training[i]; return {key, name, category, tvl, mcap, fit: round(g.tvl * exp(dot(F.d.row(g), F.b)))}})};
}
