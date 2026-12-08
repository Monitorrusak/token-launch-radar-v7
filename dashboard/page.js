/* Radar page: paints board.json at once, recomputes the board here and checks it. Routes: #/ (board), #/ledger, #/traded, #/model, #/p/<slug>. */
(function () {
const R = Radar, SNAP = RADAR_SNAPSHOT, FILE = RADAR_BOARD, usd = R.usd, D = R.SCENARIO, $ = id => document.getElementById(id), app = $('app'), J = JSON.stringify,
	esc = s => String(s).replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';'), on = (ev, f) => app.addEventListener(ev, f),
	pct = (x, d = 1) => (x * 100).toFixed(d) + '%', p0 = x => pct(x, 0), f1 = x => x.toFixed(1), f2 = x => x.toFixed(2), f3 = x => x.toFixed(3), x1 = x => '×' + f1(x), mul = x => x.toPrecision(3), mo = m => m === null ? 'n/a' : f1(m), rng = (a, c) => usd(a) + '–' + usd(c),
	signed = x => (x < 0 ? '-' : '+') + usd(abs(x)), net = x => signed(round(x)).replace(/\.00$/, ''), change = x => x === null ? 'n/a' : (x > 0 ? '+' : '') + f1(x) + '%',
	each = (list, f) => list.map(f).join(' / '),
	START = {q: '', cat: '', chain: '', tier: '', quick: '', call: '', lane: '', sort: 'rank', dir: 1, dep: D.deposit, share: D.share, mit: 'trigger'};
let st = {...START}, view = 'board', base = FILE, proof, priced;
const boardFor = () => (st.dep === D.deposit && st.share === D.share ? base : R.build(SNAP, {deposit: st.dep, share: st.share}, (priced ||= R.price(SNAP))));

function check(f) {
	const rs = f.rows, equal = rs.filter((r, i) => J(r) === J(FILE.rows[i])).length;
	return {equal,
		ident: rs.filter(r => abs(r.tvl_carried_usd * r.multiple * r.launch_odds / r.implied_value_usd - 1) <= 5e-5 / r.multiple + 5e-5 / r.launch_odds + 1 / r.implied_value_usd).length,
		ok: equal === rs.length && rs.length === FILE.rows.length && Object.keys(f).every(k => k === 'rows' || J(f[k]) === J(FILE[k]))};
}

const query = () => new URLSearchParams(Object.entries(st).filter(([k, v]) => v !== START[k])).toString(),
	hash = v => '#/' + (v === 'board' ? '' : v) + (query() ? '?' + query() : ''), VIEWS = {board: drawBoard, ledger: drawLedger, traded: drawTraded, model: drawModel};
function route() {
	const [path, q] = location.hash.replace(/^#\/?/, '').split('?'), slug = path.startsWith('p/') ? decodeURIComponent(path.slice(2)) : null;
	if (slug === null || q !== undefined) {st = {...START}; for (const [k, v] of new URLSearchParams(q)) if (k in START) st[k] = typeof START[k] === 'number' ? +v : v}
	view = VIEWS[path] ? path : 'board';
	const b = boardFor();
	$('tabs').innerHTML = [['board', 'Board', b.rows.length], ['ledger', 'Ledger', b.ledger.total], ['traded', 'Traded tokens', b.value.families], ['model', 'Model checks']].map(([v, t, n]) => `<a href="${hash(v)}"${v === view ? ' class="on"' : ''}>${t} <b>${n ?? ''}</b></a>`).join('');
	$('hl').textContent = `${b.rows.length} pre-token protocols ranked by implied value, farm plans costed at ${usd(b.scenario.deposit)}.`;
	$('meta').textContent = `Snapshot ${b.as_of} · floor ${usd(SNAP.floor_usd)}`;
	slug === null ? VIEWS[view](b) : detail(b, slug);
	app.removeAttribute('aria-busy');
}
function go() {history.replaceState(null, '', hash(view)); route()}

const TIERS = [['watch', 'Watchlist', r => r.watchlist], ['parent', 'Parent inferred', r => r.parented], ['floor', 'Below the floor', r => !r.watchlist && !r.parented]],
	QUICK = [['up', 'Rising 7d', r => r.change_7d >= 5], ['young', 'Under 6 mo', r => (r.months_no_token ?? 99) < 6], ['guard', 'Odds halved', r => r.guard < 1]],
	CALLS = ['FARM', 'MARGINAL', 'SKIP'].map(c => [c, c, r => r.farm.call === c]), CHIPS = {tier: TIERS, quick: QUICK, call: CALLS},
	COLS = [['rank', '#'], ['name', 'Protocol', 'l'], ['tvl_usd', 'TVL'], ['change_7d', '7d'], ['months_no_token', 'Months'], ['multiple', '× Mult'], ['launch_value_usd', '= Launch'], ['launch_odds', '× Odds'], ['implied_value_usd', '= Implied'], ['farm.net_usd', 'Call · net', 'l'], ['farm.net_per_hour', '$ / hour']],
	get = (r, p) => p.split('.').reduce((o, k) => o[k], r),
	has = (...s) => {const q = st.q.trim().toLowerCase(); return !q || s.some(x => x.toLowerCase().includes(q))},
	passes = (r, skip) => has(r.name, r.slug) && (!st.cat || r.category === st.cat) && (!st.chain || r.chains.includes(st.chain)) && Object.keys(CHIPS).every(k => k === skip || !st[k] || (CHIPS[k].find(x => x[0] === st[k])?.[2](r) ?? 1)),
	visible = b => b.rows.filter(r => passes(r)).sort((a, c) => {const x = get(a, st.sort) ?? -999, y = get(c, st.sort) ?? -999; return ((typeof x === 'string' ? x.localeCompare(y) : x - y) || a.rank - c.rank) * st.dir});
function pick(k, v) {
	if (k === 'clear') st = {...START};
	else if (k === 'mit') {const s = new Set(st.mit.split(',').filter(Boolean)); s.delete(v) || s.add(v); st.mit = [...s].join(','); location.hash = location.hash.split('?')[0] + (query() ? '?' + query() : ''); return}
	else if (k === 'csv' || k === 'json') return save(k === 'json');
	else if (k === 'sort') {st.dir = st.sort === v ? -st.dir : ['rank', 'name'].includes(v) ? 1 : -1; st.sort = v}
	else {if (k === 'tier') view = 'board'; st[k] = typeof START[k] === 'number' ? +v : st[k] === v && v ? '' : v}
	go();
}
const chips = (b, k, all, list = CHIPS[k], n = f => b.rows.filter(r => passes(r, k) && (!f || f(r))).length) => `<div class="chips">${[...(all ? [['', all]] : []), ...list].map(([v, t, f]) => `<button data-k="${k}" data-v="${v}" class="${st[k] === v ? 'on' : ''}">${t} <b>${n(f)}</b></button>`).join('')}</div>`,
	sel = (k, label, list, all, fmt = x => x) => `<select data-k="${k}" aria-label="${label}">${(all ? [''] : []).concat(list).map(v => `<option value="${esc(v)}"${String(v) === String(st[k]) ? ' selected' : ''}>${v === '' ? all : esc(fmt(v))}</option>`).join('')}</select>`,
	search = () => `<input type="search" id="q" aria-label="Search" placeholder="Search protocol or slug" value="${esc(st.q)}">`;
const tbl = (cls, cols, rows) => `<table class="${cls}"><tr>${cols.map(c => `<th${c[0] === '<' ? ' class="l"' : ''}>${c[0] === '<' ? c.slice(1) : c}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map((v, i) => `<td class="${cols[i][0] === '<' ? 'l' : 'n'}">${v}</td>`).join('')}</tr>`).join('')}</table>`,
	call = (c, t = c) => `<span class="call ${c}">${t}</span>`, small = (...t) => t.filter(Boolean).map(x => `<small>${x}</small>`).join(''), td = (c, m, s) => `<td class="${c}">${m}${s ? `<span class="sub">${s}</span>` : ''}</td>`;
const formula = (b, r = b.rows[0]) => `<p class="formula"><b>implied value</b> = <span>TVL</span> × <span>7-day carry</span> × <span>multiple</span> × <span>peer launch rate by age</span> <em>e.g. ${esc(r.name)}: ${usd(r.tvl_usd)} × ${f3(r.tvl_carried_usd / r.tvl_usd)} × ${mul(r.multiple)} × ${pct(r.launch_odds, 2)} = <strong>${usd(r.implied_value_usd)}</strong></em></p>`;
function strip(b) {
	const L = b.ledger, V = b.value, O = b.odds, W = V.scores, k = proof, n = b.rows.length, v = b.rows.map(r => r.implied_value_usd), watch = b.rows.filter(r => r.watchlist).length, leak = V.placebo.noise.kept || O.placebo.kept,
		once = L.ranked + L.traded + L.excluded === L.total && !L.open, all = watch === L.watchlistTotal, shown = v.every((x, i) => Number.isInteger(x) && x > 0 && (!i || x <= v[i - 1])), good = k && k.ok && k.ident === n,
		ties = max(...b.rows.map(r => r.tie)),
		ok = x => x ? 'OK' : 'FAIL', cl = x => x ? 'ok' : 'bad', big = (a, c) => `<b>${a} <i>${c}</i></b>`, lanes = (f, sep) => L.lanes.map(f).join(sep),
		card = ([c, h, body, key]) => `<div class="cell ${c}"${key ? ` data-k="tier" data-v="${key}"` : ''}><span>${h}</span>${body}</div>`;
	return `<div class="cells">${[
		[cl(all), 'Watchlist covered', big(`${watch}/${L.watchlistTotal}`, ok(all)) + small(`plus ${n - watch} more`), 'watch'],
		[cl(shown), 'Every ranked row has a value', big(`${n}/${n}`, ok(shown)) + small(`${usd(v[0])} down to ${usd(v[n - 1])}, in order`, `${ties} tie groups`)],
		[k ? cl(good) : '', 'Page vs board.json', big(k ? ok(good) : '…', k ? 'equal' : 'recomputing') + small(k ? `${k.equal}/${n} rows match Node, figures and steps` : 'board.json meanwhile', k && `factors multiply to value ${k.ident}/${n}`)],
		[cl(once), 'One closed path each', big(`${L.total - L.open}/${L.total}`, ok(once)) + `<b class="seg">${lanes((l, i) => `<a href="#/ledger?lane=${l.lane}" title="${l.lane.toLowerCase()}: ${esc(l.why)}" style="flex:${l.count};background:var(--${i < 3 ? 'au' : i < 5 ? 'bl' : 'd'})"></a>`, '')}</b>` + small(lanes(l => `<a href="#/ledger?lane=${l.lane}" title="${esc(l.why)}">${l.count} ${l.lane.toLowerCase()}</a>`, ' · '))],
		[cl(!leak), 'Held-out check, walk-forward', `<b>${x1(W.model_wf.median)} <i>median miss vs ${x1(W.flat_wf.median)} flat</i> <u class="${leak ? 'down' : 'up'}" title="${V.placebo.draws} noise draws">${leak ? 'PLACEBO LEAK' : 'placebo rejected'}</u></b>`
			+ small(`<a href="${hash('model')}">mean ${x1(W.model_wf.miss)} vs ${x1(W.flat_wf.miss)} · model checks</a>`)]].map(card).join('')}</div>${formula(b)}`;
}

function tr(r, top) {
	const f = r.farm, u = r.change_7d, ch = r.chains, tag = (c, t) => `<span class="tag ${c}">${t}</span>`, w = max(3, round(log(r.implied_value_usd / 3e5) / log(top / 3e5) * 40));
	return `<tr data-slug="${r.slug}" class="t${r.tie % 2}">${td('n', r.rank, r.rank_band.join('–') + ' · T' + r.tie)}${td('l', `<a href="#/p/${r.slug}">${esc(r.name)}</a>` + (r.watchlist ? tag('w', 'WATCH') : '') + (r.parented ? tag('p', 'PARENT') : '') + (r.twin ? tag('p', '≈' + esc(r.twin)) : '') + r.gaps.map(g => tag('d', 'NO\u00a0' + g)).join('') + (r.extrapolated ? tag('d', 'EXTRAP') : ''),
		`${r.category} · ${ch.includes(st.chain) ? st.chain : ch[0]}${ch.length > 1 ? ' +' + (ch.length - 1) : ''}`)}${td('n', usd(r.tvl_usd))}${td('n ' + (u > 0 ? 'up' : u < 0 ? 'down' : ''), change(u), '×' + f3(r.tvl_carried_usd / r.tvl_usd))}${td('n', mo(r.months_no_token))}`
		+ td('n', mul(r.multiple)) + td('n', usd(r.launch_value_usd)) + td('n', pct(r.launch_odds), [r.guard < 1 && pct(r.hazard) + '×½', r.peer_n < 5 && r.peer_n + ' peer' + (r.peer_n === 1 ? '' : 's')].filter(Boolean).join('<br>')) + td('n val', `<i style="width:${w}px"></i><b>${usd(r.implied_value_usd)}</b>`, rng(r.implied_p25_usd, r.implied_p75_usd))
		+ td('f', call(f.call, f.call + ' ' + net(f.net_usd)), f.breakeven_odds > 1 ? "can't break even" : `needs ${p0(f.breakeven_odds)} odds`) + td('n ' + (f.net_per_hour > 0 ? 'up' : 'down'), signed(f.net_per_hour), `best ${usd(f.best_deposit)}`) + '</tr>';
}
function rail(b, rows) {
	const F = b.farm, dep = usd(b.scenario.deposit),
		cover = r => r.launch_odds / r.farm.breakeven_odds, ph = r => r.farm.net_per_hour / R.FARM_PER_HOUR, close = r => min(ph(r), cover(r) / F.cover_min), best = [...rows].sort((x, y) => close(y) - close(x)).slice(0, 15),
		need = r => r.farm.call === 'FARM' ? call('FARM') : r.change_7d <= -20 ? 'TVL ' + change(r.change_7d) : close(r) === ph(r) ? `+${usd(R.FARM_PER_HOUR - r.farm.net_per_hour)}/h` : `odds ${f2(cover(r))}/${F.cover_min}×`;
	return `<aside class="rail"><section><h2>Closest to FARM in view <span>${rows.filter(r => r.farm.call === 'FARM').length} FARM at ${dep}</span></h2>
${tbl('terms', ['<Protocol', 'Net', '$ / h', '<Needs'], best.map(r => [`<a href="#/p/${r.slug}">${esc(r.name)}</a>${r.extrapolated ? ' <span class="mute">EXTRAP</span>' : ''}`, net(r.farm.net_usd), signed(r.farm.net_per_hour), need(r)]))}
<p class="note">FARM rests on an assumed ${p0(F.trigger)} exit credit: ${each(F.credits, c => c.FARM)} FARM at ${each(F.credits, c => p0(c.credit))}.</p></section></aside>`;
}
function drawBoard(b) {
	const rows = visible(b), col = COLS.find(c => c[0] === st.sort) || COLS[0], F = b.farm, name = k => CHIPS[k].find(x => x[0] === st[k])?.[1], chains = new Map();
	for (const r of b.rows) for (const c of r.chains) chains.set(c, (chains.get(c) || 0) + 1);
	const act = [st.q && `“${st.q}”`, name('tier'), st.cat, st.chain, name('quick'), name('call')].filter(Boolean), th = c => `<th data-k="sort" data-v="${c[0]}" class="${c[2] || ''}${c === col ? ' sorted' : ''}">${c[1]}${c === col ? (st.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`;
	app.innerHTML = strip(b) + `<div class="controls">${search()}${sel('cat', 'Category', [...new Set(b.rows.map(r => r.category))].sort(), 'All categories')}${chips(b, 'tier', 'All ranked')}</div>
<div class="controls">${sel('chain', 'Chain', [...chains.keys()].sort((x, y) => chains.get(y) - chains.get(x) || (x < y ? -1 : 1)), 'All chains', c => `${c} (${chains.get(c)})`)}${chips(b, 'quick')}${chips(b, 'call', 'Any call')}
<label>Deposit ${sel('dep', 'Deposit', F.tiers, 0, usd)}</label><label>Drop share ${sel('share', 'Drop share', F.shares, 0, p0)}</label><button data-k="csv">CSV</button><button data-k="json">JSON</button>${query() ? '<button data-k="clear">Clear</button>' : ''}</div>
<div class="caption"><span>Showing <b>${rows.length} of ${b.rows.length}</b>${act.length ? ' · <b>' + esc(act.join(' + ')) + '</b>' : ''} · sorted by <b>${col[1].replace(/^[×=] /, '')} ${st.dir > 0 ? '▲' : '▼'}</b></span></div>
<div class="layout"><div class="tablewrap"><table><thead><tr>${COLS.map(th).join('')}</tr></thead><tbody>${rows.map(r => tr(r, b.rows[0].implied_value_usd)).join('')}</tbody></table>${rows.length ? '' : '<p class="note">No protocol matches.</p>'}</div>${rail(b, rows)}</div>
<p class="fine"><b>Calls</b> FARM: net above $0, $${R.FARM_PER_HOUR} an hour, odds ${F.cover_min}× break-even, TVL not down 20% in 7 days · MARGINAL: net above $0 · SKIP: the rest. <b>Marks</b> EXTRAP: TVL beyond the fit. P25–P75: held-out miss. T<i>n</i>: tie group, rows one rank band (${b.boot} refits) cannot separate.</p>`;
}

// size curve, log scales; r: one protocol's launch range, ring: its nearest tokens
const curve = (ps, W, H, r, ring) => {
	const tv = ps.map(q => q.tvl), mc = ps.flatMap(q => [q.mcap, q.fit]);
	if (r) {tv.push(r.tvl_carried_usd); mc.push(r.launch_p25_usd, r.launch_p75_usd)}
	const span = (a, n) => {const l = log(min(...a)), h = log(max(...a)); return x => ((log(x) - l) / (h - l) * n).toFixed(1)}, X = span(tv, W - 12), Y = span(mc, H - 12), mx = r && X(r.tvl_carried_usd);
	return `<section class="card"><h2>Size curve <span>market cap vs TVL, ${ps.length} tokens</span></h2><svg class="sc" viewBox="0 0 ${W} ${H}" aria-label="Market cap against TVL"><g transform="translate(6 ${H - 6}) scale(1 -1)">${ps.map(q => `<circle${ring?.has(q.key) ? ' class="nr"' : ''} data-p="${q.key}" cx="${X(q.tvl)}" cy="${Y(q.mcap)}" r="2"><title>${esc(q.name)}: cap ${usd(q.mcap)}, TVL ${usd(q.tvl)}, curve says ${usd(q.fit)}</title></circle>`).join('')}<polyline points="${ps.toSorted((a, c) => a.tvl - c.tvl).map(q => X(q.tvl) + ',' + Y(q.fit)).join(' ')}"/>${r ? `<path d="M${mx} ${Y(r.launch_p25_usd)}V${Y(r.launch_p75_usd)}"/><circle class="me" cx="${mx}" cy="${Y(r.launch_value_usd)}" r="4"/>` : ''}</g></svg><p class="fine">Log scales: TVL ${rng(min(...tv), max(...tv))} across, cap ${rng(min(...mc), max(...mc))} up. Dots: tokens${ring ? ', bright the five nearest' : ''}; line: fit${r ? `; gold: ${esc(r.name)} with a token, P25–P75` : ''}.</p></section>`;
};
const sheet = (ctl, cap, table, fine) => app.innerHTML = `<div class="controls">${search()}${ctl}</div>
<div class="caption"><span>Showing <b>${cap}</b></span></div><div class="layout"><div class="tablewrap">${table}</div></div><p class="fine">${fine}</p>`;
function drawLedger(b) {
	const L = b.ledger, hit = SNAP.protocols.map(p => {
		const r = b.rows.find(x => x.slug === p.slug), lane = r ? r.lane : hasToken(p) ? (p.mcap_usd > 0 ? 'TOKEN' : 'NOCAP') : 'ASIDE';
		return {p, r, lane, why: r?.why ?? (lane === 'ASIDE' ? setAsideReason(p) : LANES[lane])}}).filter(x => has(x.p.name, x.p.slug, x.why, cat(x.p))), rows = hit.filter(x => !st.lane || x.lane === st.lane).sort((x, y) => y.p.tvl_usd - x.p.tvl_usd);
	sheet(chips(b, 'lane', 'All', L.lanes.map(l => [l.lane, l.lane.toLowerCase(), x => x.lane === l.lane]), f => hit.filter(x => !f || f(x)).length), `${rows.length} of ${L.total}</b> protocols, largest TVL first`,
		tbl('led', ['<Protocol', '<Lane', '<Why', '<Category', 'TVL'], rows.map(({p, r, lane, why}) => [r ? `<a href="#/p/${r.slug}">${esc(p.name)}</a>` : esc(p.name), lane.toLowerCase(), esc(why), esc(cat(p)), usd(p.tvl_usd)])),
		'aside: wrappers, bridges, staking, exchange products and versioned names continue a protocol, not launch one; the rule is a guess.');
}
function drawTraded(b) {
	const L = b.ledger, V = b.value, miss = f => exp(abs(log(f.mcap / f.fit))), rows = V.peers.filter(f => has(f.name, f.key)).sort((x, y) => miss(y) - miss(x));
	sheet('', `${rows.length} of ${V.families}</b> token families, worst miss first · ${L.traded} protocols record a token, ${L.tradedPriced} with a market cap`,
		tbl('led', ['<Token', '<Protocol', 'TVL', 'Market cap', 'Curve says', 'Off by'], rows.map(f => [esc(f.key), esc(f.name), usd(f.tvl), usd(f.mcap), usd(f.fit), x1(miss(f))])),
		`Off by is in-sample; held out, the curve misses by ${x1(V.miss_wf)} walk-forward, ${x1(V.miss_cv)} leave-one-out.`);
}
function drawModel(b) {
	const V = b.value, O = b.odds, W = V.scores, flag = e => /noise|placebo/.test(e.key) ? '<b class="down">rejected</b>' : e.key === 'flat' ? 'base' : e.kept ? '<b class="up">kept</b>' : 'no',
		terms = (T, name, f, flat, h) => tbl('terms', ['<' + name, h, 'Walk', ''], T.table.map(e => [e.key === 'flat' ? flat : esc(e.label), f(e.cv), f(e.wf), flag(e)]));
	app.innerHTML = formula(b) + `<div class="cols"><div><section class="card"><h2>Held-out scores</h2>${tbl('terms', ['<Miss = e^|ln cap − ln fit|, held out', 'Model', 'Baseline'], [['Median, walk-forward', 'wf', 'median'], ['Median, leave-one-out', 'cv', 'median'], ['Mean, walk-forward', 'wf', 'miss']].map(([t, k, m]) => [t, x1(W['model_' + k][m]), x1(W['flat_' + k][m])]).concat([['Odds Brier, walk-forward', f3(O.brier_wf), f3(O.base_wf)], ['Odds AUC, walk-forward', f2(O.auc_wf), ''], ['P25–P75 holds (aim 50)', p0(V.in_band), '']]))}</section>
<section class="card"><h2>Held-out term tests</h2>${terms(V, `Launch value, ${V.families} tokens`, x => '×' + f2(x), 'Flat multiple', 'LOO')}
${terms(O, `Launch odds, ${O.peers} peers`, f3, 'Base rate', 'Fold')}
<p class="note">A term stays if both held-out misses fall and a placebo does not. LOO: leave one out; Fold: 10-fold; Walk: train older, test newer.</p></section></div>
${curve(V.peers, 700, 590)}</div>`;
}

function save(json) {
	const K = [...COLS.map(c => c[0]), 'slug', 'category', 'lane', 'why', 'tie', 'rank_band', 'farm.chain', 'farm.call', 'farm.best_deposit', 'farm.best.call', 'farm.chance', 'farm.worst'], rows = visible(boardFor()), a = document.createElement('a'),
		csv = [[...K, 'farm_steps'], ...rows.map(r => [...K.map(k => get(r, k)), r.farm_steps.join(' | ')])].map(l => l.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
	a.href = URL.createObjectURL(new Blob([json ? J(rows) : csv])); a.download = `radar-${rows.length}-rows.${json ? 'json' : 'csv'}`; a.click();
}

on('click', e => {e.target.closest('tr.x')?.classList.toggle('open'); const t = e.target.closest('[data-k]'), row = e.target.closest('tr[data-slug]'); if (t) {if (t.tagName !== 'SELECT') pick(t.dataset.k, t.dataset.v)} else if (row && !e.target.closest('a')) location.hash = '#/p/' + row.dataset.slug});
on('mouseover', e => {const k = e.target.closest('[data-p]')?.dataset.p; for (const el of app.querySelectorAll('[data-p]')) el.classList.toggle('hl', el.dataset.p === k)});
on('change', e => {if (e.target.tagName === 'SELECT') pick(e.target.dataset.k, e.target.value)});
on('input', e => {if (e.target.id === 'q') {st.q = e.target.value; go(); const q = $('q'); q.focus(); q.setSelectionRange(q.value.length, q.value.length)}});

function detail(b, slug) {
	const r = b.rows.find(x => x.slug === slug), V = b.value, O = b.odds, F = b.farm, back = `<a href="${hash('board')}">← Board${query() ? ' (filters kept)' : ''}</a>`;
	if (!r) {app.innerHTML = `<p class="note">${back} · ${esc(slug)} is not a ranked protocol</p>`; return}
	const p = SNAP.protocols.find(x => x.slug === slug), sc = b.scenario, mit = Object.fromEntries(st.mit.split(',').filter(Boolean).map(k => [k, 1])), g = st.mit === START.mit ? r : {...r, ...R.plan(priced ||= R.price(SNAP), slug, sc, mit)}, f = g.farm, px = pct(r.peers_with_token_now), py = pct(r.peers_with_token_later),
		list = visible(b), at = list.indexOf(r), nb = (q, t) => q ? `<a href="#/p/${q.slug}">${t(q)}</a>` : '',
		ps = V.peers, near = ps.map(q => ({...q, d: abs(log(q.tvl / p.tvl_usd)) + (q.category === r.category ? 0 : .7)})).sort((a, c) => a.d - c.d).slice(0, 5),
		parts = (l, t, what) => l.map(e => (e.key === 'base' ? what : t.table.find(x => x.key === e.key).label) + ' ×' + f2(e.factor)).join(' · '), band = `P25–P75 ${rng(r.implied_p25_usd, r.implied_p75_usd)}`,
		MIT = [['trigger', 'Exit trigger'], ['half', 'Half deposit'], ['short', '6 months']], box = ([k, t]) => `<label><input type="checkbox" data-k="mit" data-v="${k}"${mit[k] ? ' checked' : ''}> ${t}</label>`,
		ch = f.tiers.map(t => t.chance), lo = min(...ch), hi = max(...ch), wide = hi - lo > .05,
		mrow = (t, k, fm, m = 1) => {const x = m * (f[k] - f.mit.none[k]); return [t, fm(f.mit.none[k]), fm(f[k]), abs(x) < .5 ? '–' : m > 1 ? (x > 0 ? '+' : '') + x.toFixed(0) + ' pts' : net(x)]},
		srows = f.steps.map((x, i) => [i < 9 ? i + 1 : '', x.rel, `<span title="${esc(x.when + (x.tip && ' · ' + x.tip))}"><b>${x.name}</b> ${esc(x.text)}</span>`, x.cost ? usd(x.cost) : '–', x.min ? hours(x.min) : '–', x.tx || '–']),
		lw = x => max(2, round((Math.log10(x) - 4) * 16.5)),
		line = (a, v, n, w, tip, c = '') => `<tr${tip ? ' class="x"' : ''}><td class="l">${a}</td><td class="n">${v}</td><td class="bars">${w ? `<i class="bar ${c}" style="width:${w}%"></i>` : ''}</td><td class="l why">${n}</td></tr>${tip ? `<tr class="tip"><td colspan="3"></td><td class="l why">${tip}</td></tr>` : ''}`;
	app.innerHTML = `<p class="crumbs">${back}<span>${at < 0 ? '' : nb(list[at - 1], q => `‹ #${q.rank} ${esc(q.name)}`) + nb(list[at + 1], q => `#${q.rank} ${esc(q.name)} ›`)}</span></p>
<section class="hero"><div><div class="eyebrow">#${r.rank} of ${b.rows.length} · ${r.category} · ${p.chains.join(', ')}</div>
<h2>${esc(r.name)} ${call(f.call, f.call + ' ' + net(f.net_usd))} ${call(f.best.call, 'best ' + usd(f.best_deposit) + ': ' + f.best.call + ' ' + net(f.best.net_usd))}</h2><div class="mute">${esc(r.why)}; DefiLlama records no token (<span class="mono">${r.slug}</span>)</div></div>
<div class="worth"><div class="eyebrow">Implied value</div><div class="big">${usd(r.implied_value_usd)}</div><div class="mono mute">rank ${r.rank_band.join('–')} in ${b.boot} refits · tie group T${r.tie}, ${b.rows.filter(x => x.tie === r.tie).length} ranked · ${p0(f.chance)} chance of a net gain at ${usd(f.deposit_usd)}</div></div></section>
<div class="cols"><div><section class="card"><h2>How ${usd(r.implied_value_usd)} follows from the snapshot <span>log bars, blue: share · ▸ opens a row</span></h2><table class="wf">
${line('TVL today', usd(p.tvl_usd), `DefiLlama ${b.as_of}`, lw(p.tvl_usd))}
${line('7-day carry ×' + f3(r.tvl_carried_usd / r.tvl_usd), usd(r.tvl_carried_usd), `${change(p.change_7d)} in 7 days, carried 4 weeks at half pace (cap ±25%)${V.carry.used ? '' : '; not used, it failed the held-out test'}`, lw(r.tvl_carried_usd))}
${line('Multiple ×' + mul(r.multiple), '—', 'market cap per dollar of TVL', 0, parts(r.value_factors, V, 'base'))}
${line('With a token', usd(r.launch_value_usd), `${usd(r.tvl_carried_usd)} × ${mul(r.multiple)} · P25–P75 ${rng(r.launch_p25_usd, r.launch_p75_usd)}`, lw(r.launch_value_usd))}
${line('Peers with a token', r.peer_n ? px : '—', `${r.months_no_token === null ? UNDATED_MONTHS + ' months, imputed' : mo(r.months_no_token) + ' months'}, ${r.peer_n || 'no same-age'} peers`, r.peer_n ? round(r.peers_with_token_now * 100) : 0, parts(r.odds_factors, O, 'base odds'), 'pr')}
${line('Odds ×' + pct(r.launch_odds), '—', `${py} of peers in 12 months${r.guard < 1 ? ' × ' + r.guard + (r.twin ? ' (traded sibling ' + esc(r.twin) + ')' : ' (inferred parent)') : ''}`, round(r.launch_odds * 100), `(${py} − ${px}) / (1 − ${px}) = ${pct(r.hazard)}`, 'pr')}
${line('Implied value', usd(r.implied_value_usd), `${band}, the held-out multiple miss only`, lw(r.implied_value_usd))}</table></section>
<section class="card"><h2>Nearest traded tokens <span>by TVL, same category first</span></h2>${tbl('wf', ['<Token', 'TVL', 'Cap', 'Curve says'], near.map(q => [`<span data-p="${q.key}">${esc(q.name)} <span class="mute">${esc(q.key)}</span></span>`, usd(q.tvl), usd(q.mcap), usd(q.fit)]))}</section></div>
${curve(ps, 396, 160, r, new Set(near.map(q => q.key)))}</div>
<section class="card"><h2>Farm plan <span>${usd(f.deposit_usd)} on ${f.chain}, ${p0(sc.share)} of the launch to depositors, ${f.months} months from ${f.steps[0].when} to ${f.steps.at(-1).when}${st.mit ? ', with ' + MIT.filter(m => mit[m[0]]).map(m => m[1].toLowerCase()).join(' + ') : ', no mitigation'}${wide ? '' : `, chance of a net gain ${p0(lo)}–${p0(hi)} at any size`}</span></h2>
<p class="formula"><span>Drop</span> ${usd(f.drop_usd)} − <span>Fees</span> ${usd(f.fees_usd)} − <span>Holding</span> ${usd(f.hold_usd)} − <span>Loss</span> ${usd(f.risk_usd)} = <strong>${signed(f.net_usd)}</strong> <em>${signed(f.net_per_hour)} an hour ${call(f.call)} · ${f.breakeven_odds > 1 ? "can't break even" : 'break-even odds ' + pct(f.breakeven_odds)} · at ${usd(f.best_deposit)}: ${f.best.call} ${signed(f.best.net_usd)}</em></p>
<div class="fp">${tbl('steps', ['#', 'When', '<Step', 'Cost', 'Hands-on', 'Tx'], srows)}
<div class="mix">${tbl('grid', ['<Net by deposit', ...F.shares.map(s => p0(s) + ' drop'), ...(wide ? ['Chance'] : [])], f.net_grid.map((n, i) => [usd(F.tiers[i]) + (F.tiers[i] === f.best_deposit ? ' <b>best</b>' : ''), ...n.map((x, j) => `<span class="${x > 0 ? 'up' : 'mute'}${F.tiers[i] === f.deposit_usd && F.shares[j] === sc.share ? ' cur' : ''}">${net(x)}</span>`), ...(wide ? [p0(f.tiers[i].chance)] : [])]))}
${tbl('grid', ['<Main risks', 'Chance', 'Mean net'], f.risks.map(k => [esc(k.what), pct(k.chance), net(k.impact)]))}
${tbl('grid mits',['<' + MIT.map(box).join(' '), 'None', 'Selected', 'Δ'], [mrow('Expected net', 'net_usd', net), mrow('Chance of a net gain', 'chance', p0, 100), ...['p10', 'p50', 'p90'].map(k => mrow('Net ' + k.toUpperCase(), k, net)), mrow('Worst case', 'worst', net)])}</div></div>
<p class="fine">Assumed, not measured: loss rate by TVL tier, a ${p0(F.trigger)} exit credit (a drain shows in TVL, a one-block exploit does not), holding costs by category.</p></section>`;
	app.scrollTop = 0;
}

onhashchange = route;
route();
setTimeout(() => {base = R.build(SNAP, null, (priced ||= R.price(SNAP))); proof = check(base); route()}, 30);
})();
