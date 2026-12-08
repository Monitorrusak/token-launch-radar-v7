/* Core: assumptions, small maths, ridge fits, held-out tests, term chooser (scripts share one scope). */
const {max, min, exp, log, abs} = Math,
	SCENARIO = {deposit: 10000, share: 0.1, months: 12, billRate: 0.04},
	UNDATED_MONTHS = 20;

const clamp = (x, lo, hi) => min(hi, max(lo, x)),
	sum = a => a.reduce((s, x) => s + x, 0),
	mean = a => (a.length ? sum(a) / a.length : 0),
	dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0),
	sigmoid = t => 1 / (1 + exp(-t)),
	round = (x, d = 0) => Math.round(x * 10 ** d) / 10 ** d,
	quantile = (a, q) => {const s = [...a].sort((x, y) => x - y), at = (s.length - 1) * q, i = Math.floor(at);
	return s.length ? s[i] + ((s[i + 1] ?? s[i]) - s[i]) * (at - i) : 0};
function usd(n) {
	const a = abs(n), [div, digits, unit] = a >= 1e9 ? [1e9, 2, 'B'] : a >= 1e6 ? [1e6, 1, 'M'] : a >= 1e3 ? [1e3, 1, 'k'] : [0];
	return (n < 0 ? '-$' : '$') + (div ? (a / div).toFixed(digits) + unit : a >= 100 ? round(a) : a.toFixed(2));
}

function weightedRidge(X, z, w, penalty) {
	const n = penalty.length, M = penalty.map((p, i) => [...penalty.map((_, j) => (i === j ? p : 0)), 0]), b = [];
	X.forEach((x, r) => {const on = x.flatMap((v, i) => (v ? i : []));
		for (const i of on) {M[i][n] += w[r] * x[i] * z[r]; for (const j of on) M[i][j] += w[r] * x[i] * x[j]}});
	for (let c = 0; c < n; c++) {
		let p = c; for (let r = c + 1; r < n; r++) if (abs(M[r][c]) > abs(M[p][c])) p = r;
		[M[c], M[p]] = [M[p], M[c]];
		for (let r = c + 1; r < n; r++) {const f = M[r][c] / (M[c][c] || 1e-12); for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]}
	}
	for (let r = n - 1; r >= 0; r--) {let s = M[r][n]; for (let k = r + 1; k < n; k++) s -= M[r][k] * b[k]; b[r] = s / (M[r][r] || 1e-12)}
	return b;
}
function fitHuberRidge(X, y, penalty) {
	let w = y.map(() => 1), b;
	for (let pass = 0; pass < 10; pass++) {
		b = weightedRidge(X, y, w, penalty);
		const miss = X.map((x, n) => y[n] - dot(x, b)), cut = 1.345 * max(0.05, 1.4826 * quantile(miss.map(abs), 0.5));
		w = miss.map(e => min(1, cut / abs(e)));
	}
	return b;
}
function fitRidgeLogit(X, y, penalty) {
	let b = penalty.map(() => 0);
	for (let step = 0; step < 8; step++) {
		const p = X.map(x => sigmoid(dot(x, b))), w = p.map(q => max(q * (1 - q), 1e-6));
		b = weightedRidge(X, X.map((x, n) => dot(x, b) + (y[n] - p[n]) / w[n]), w, penalty);
	}
	return b;
}

function designFor(terms, cats) {
	const penalty = [0], spans = [], probe = {tvl: 1e8, growth: 0, months: 0, chains: 1, members: 1};
	for (const t of terms) {
		const from = penalty.length;
		penalty.push(...(t.byCategory ? cats.map(() => 4) : t.columns(probe).map(() => 0.01)));
		spans.push({key: t.key, from, to: penalty.length});
	}
	return {penalty, spans, row: f => [1, ...terms.flatMap(t => (t.byCategory ? cats.map(c => +(f.category === c)) : t.columns(f)))]};
}

/** Held out twice: k-fold (cv; k = n is leave-one-out) and walk-forward (wf). */
function heldOut(items, k, fit, miss, loss) {
	const n = items.length, ids = [...Array(n).keys()], age = i => items[i].months ?? 1e9, oldest = ids.slice().sort((a, b) => age(b) - age(a)),
		start = Math.floor(n * 0.4), step = Math.ceil((n - start) / 3), kFold = [], forward = [];
	for (let f = 0; f < k; f++) kFold.push({train: ids.filter(i => i % k !== f), test: ids.filter(i => i % k === f)});
	for (let s = start; s < n; s += step) forward.push({train: oldest.slice(0, s), test: oldest.slice(s, s + step)});
	const go = folds => {const misses = [];
		for (const {train, test} of folds) {const m = fit(train.map(i => items[i])); for (const i of test) {const e = miss(m, items[i]); if (e != null) misses.push(e)}}
		return [mean(misses.map(loss)), misses]};
	const [[cv, misses], [wf, wfMisses]] = [kFold, forward].map(go);
	return {cv, wf, misses, wfMisses};
}

const termVerdict = (key, label, ok, t, back = x => x) => ({key, label, kept: ok, cv: round(back(t.cv), 4), wf: round(back(t.wf), 4)});
/** Forward selection in a fixed order: a term stays if both held-out misses fall; every verdict is tabled. */
function chooseTerms(terms, test) {
	const kept = [];
	let now = test([]);
	const table = [termVerdict('flat', null, true, now)];
	for (const t of terms) {
		const trial = test([...kept, t]), ok = trial.cv < now.cv && trial.wf < now.wf;
		table.push(termVerdict(t.key, t.label, ok, trial));
		if (ok) {kept.push(t); now = trial}
	}
	return {kept, table, final: now};
}

const factorParts = (fit, f) => {const x = fit.d.row(f), {b} = fit, factor = (key, v) => ({key, factor: round(exp(v), 4)});
	return [factor('base', b[0]), ...fit.d.spans.map(({key, from, to}) => factor(key, sum(x.slice(from, to).map((c, i) => c * b[from + i]))))]};
const seeded = seed => () => {seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296};
