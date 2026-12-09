// Audits a finished build (the folder main.ts wrote) against the bounty's own limits, without running the model again.
//   node tools/verify.mjs [out] [--input <snapshot.json>] [--against <other out folder>]
// With --input the board goes through the very gate main.ts uses (lib/gate.ts, watchlist included); without it the rows are
// checked for everything but the snapshot (slugs known, watchlist covered). With --against both folders must hold the same files
// with the same bytes, which is what the grader's two runs have to produce.
// Exit status 0 when every check passes, 1 otherwise. Node 22, standard library only.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { boardRefusal } from '../lib/gate.ts';

const DOSSIER_MAX = 1_572_864; // bytes the gate takes for dossier.json
const TEXT_MAX = 65_536; // bytes of dashboard source the dossier keeps
const PAGE_BUDGET = 64_000; // this entry's own ceiling for the dashboard source, a little under the dossier's text budget
const IMAGE_MAX = 512 * 1024; // bytes the gate takes for one screenshot

const args = process.argv.slice(2);
const flag = (name) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : undefined);
const out = args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--'))) ?? 'out';

const results = [];
const check = (name, ok, detail) => results.push({ name, ok, detail });

/** Every regular file under `dir`, as sorted paths relative to it. */
function listFiles(dir) {
  const found = [];
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) found.push(...listFiles(path).map((p) => join(name, p)));
    else found.push(name);
  }
  return found;
}

const sha = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');

/** A PNG's width and height from its IHDR chunk, or null when the file is not a PNG. */
function pngSize(path) {
  const head = readFileSync(path).subarray(0, 24);
  return head.length === 24 && head.toString('latin1', 1, 4) === 'PNG' ? [head.readUInt32BE(16), head.readUInt32BE(20)] : null;
}

if (!existsSync(join(out, 'board.json'))) {
  console.error(`verify: no board.json in ${out}: run main.ts first (MAKEFUN_OUTPUT_DIR=${out} node main.ts --input <snapshot.json>)`);
  process.exit(1);
}

// 1. The board, through the gate.
const board = JSON.parse(readFileSync(join(out, 'board.json'), 'utf8'));
const inputPath = flag('input');
if (inputPath !== undefined) {
  const snapshot = JSON.parse(readFileSync(inputPath, 'utf8'));
  const refusal = boardRefusal(board.rows, snapshot);
  check('board passes the gate', refusal === null, refusal ?? `${board.rows.length} rows, watchlist covered`);
} else {
  // Without the snapshot: stand in a snapshot that knows exactly the board's own slugs and has no watchlist.
  const snapshot = { protocols: board.rows.map((r) => ({ slug: r.slug })), watchlist: [] };
  const refusal = boardRefusal(board.rows, snapshot);
  check('board shape (no snapshot given)', refusal === null, refusal ?? `${board.rows.length} rows, ranks 1..${board.rows.length}, values not rising`);
}
const stepCounts = board.rows.map((r) => r.farm_steps.length);
check('farm steps per row', Math.min(...stepCounts) >= 3 && Math.max(...stepCounts) <= 12, `${Math.min(...stepCounts)} to ${Math.max(...stepCounts)}`);

// 2. The dossier.
const dossierPath = join(out, 'dossier.json');
if (existsSync(dossierPath)) {
  const bytes = statSync(dossierPath).size;
  const dossier = JSON.parse(readFileSync(dossierPath, 'utf8'));
  const textBytes = Buffer.byteLength(dossier.text, 'utf8');
  check('dossier.json size', bytes <= DOSSIER_MAX, `${bytes} of ${DOSSIER_MAX} bytes`);
  check('dossier text within the 64 KiB budget', textBytes <= TEXT_MAX, `${textBytes} of ${TEXT_MAX} bytes`);
  check('dossier carries 3 images', Array.isArray(dossier.images) && dossier.images.length === 3, `${dossier.images?.length ?? 0} images`);
} else {
  check('dossier.json present', false, 'missing: main.ts writes it last');
}

// 3. The page's own source stays under this entry's ceiling.
const pageDir = join(out, 'dashboard');
if (existsSync(pageDir)) {
  const total = listFiles(pageDir).reduce((sum, name) => sum + statSync(join(pageDir, name)).size, 0);
  check('dashboard source under the entry ceiling', total <= PAGE_BUDGET, `${total} of ${PAGE_BUDGET} bytes (${PAGE_BUDGET - total} spare)`);
} else {
  check('dashboard copied', false, 'out/dashboard is missing');
}

// 4. The screenshots: PNG, 1440 wide, 800 to 1440 high, under the gate's byte limit.
const shotDir = join(out, 'screenshots');
const shots = existsSync(shotDir) ? listFiles(shotDir) : [];
check('three screenshots', shots.length === 3, `${shots.length} files`);
for (const name of shots) {
  const size = pngSize(join(shotDir, name));
  const bytes = statSync(join(shotDir, name)).size;
  const ok = size !== null && size[0] === 1440 && size[1] >= 800 && size[1] <= 1440 && bytes <= IMAGE_MAX;
  check(`screenshot ${name}`, ok, size === null ? 'not a PNG' : `${size[0]}x${size[1]}, ${bytes} bytes`);
}

// 5. Two runs, the same bytes.
const against = flag('against');
if (against !== undefined) {
  const here = listFiles(out);
  const there = listFiles(against);
  const differing = here.filter((name) => !there.includes(name) || sha(join(out, name)) !== sha(join(against, name)));
  const extra = there.filter((name) => !here.includes(name));
  check('same files, same bytes as --against', differing.length === 0 && extra.length === 0, differing.length + extra.length === 0 ? `${here.length} files identical` : [...differing, ...extra].join(', '));
}

for (const r of results) console.log(`${r.ok ? 'pass' : 'FAIL'}  ${r.name.padEnd(46)} ${r.detail}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`${results.length - failed} passed, ${failed} failed (${relative(process.cwd(), out) || '.'})`);
process.exit(failed === 0 ? 0 : 1);
