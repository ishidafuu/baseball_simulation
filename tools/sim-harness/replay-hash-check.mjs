#!/usr/bin/env node
// ============================================================
// 固定の種で回した結果のハッシュを、**比べる相手のコミット（既定は main との分かれ目）**と比べる
// （動きを変えない整理の安全網）。
//
//   node tools/sim-harness/replay-hash-check.mjs                 # main との分かれ目と比べる（違っても知らせるだけ）
//   node tools/sim-harness/replay-hash-check.mjs --strict        # 違ったら落とす（整理のとき）
//   node tools/sim-harness/replay-hash-check.mjs --base <コミット> # 比べる相手を決める（毎晩の整理は整理の前のコミット）
//   node tools/sim-harness/replay-hash-check.mjs --year          # 年度更新をまたぐ1年ぶんも比べる（重い）
//   node tools/sim-harness/replay-hash-check.mjs --print         # 今のハッシュを出すだけ（比べる相手の側で使う）
//
// 回すもの:
//   game   一人用の自動試合（6球団×120試合。`Math.random` を種で固定）→ 全選手のデータ
//   online オンラインのリーグ（種で決まる）を開幕から40回進める → リーグ本体と参加者2人のビュー
//   year   （--year のときだけ）オンラインのリーグを次の年の開幕まで進める → 同じもの
//
// ⚠ **前は結果をファイル（replay-hashes.json）に記録して比べていた**。動きを変える PR はどれも
//    `--update` で書き直すので、並行のブランチ同士が毎回このファイルでぶつかり（2026-11 だけで34回書き直し）、
//    書き直しが習慣になって整理の PR でも流してしまいうる形だった（2026-12-01 の負債の洗い出し）。
//    いまは記録を持たず、比べる相手のコミットを別の作業ツリーで同じように回して比べる。
//    CI（check.yml の replay）は、題かブランチ名が整理（整理・tidy・refactor）のときだけ `--strict`。
// ⚠ 比べる相手の作業ツリーは `git worktree` で一時的に作り、node_modules は今のものを借りる。
// ============================================================

import { quiet } from './lib/quiet.mjs';
import './lib/bootstrap.mjs';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync, mkdtempSync, symlinkSync, rmSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join } from 'node:path';
import { withSeededRandom } from '../../src/game/rng.js';
import { buildLeague, runSeason, TEAMS_DATA } from './lib/league.mjs';
import { createLeague, defaultPhasePlan, submitPhase, advanceLeagueDay } from '../../server/leagueEngine.mjs';
import { projectLeague, createViewShared } from '../../server/projection.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const SELF = fileURLToPath(import.meta.url);
const argv = process.argv.slice(2);
const PRINT = argv.includes('--print');
const YEAR = argv.includes('--year');
const STRICT = argv.includes('--strict') || process.env.REPLAY_STRICT === '1';
const baseArg = argv.includes('--base') ? argv[argv.indexOf('--base') + 1] : process.env.REPLAY_BASE || null;
const MARK = 'REPLAY_RESULT ';

const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const tryGit = (...args) => {
  try {
    return git(...args);
  } catch {
    return null;
  }
};
/** 比べる相手: `--base` か、ice-north の main との分かれ目（upstream/main → ice/main → origin/main の順に探す） */
function resolveBase() {
  if (baseArg) return tryGit('rev-parse', '--verify', `${baseArg}^{commit}`) || baseArg;
  for (const ref of ['upstream/main', 'ice/main', 'origin/main']) {
    if (!tryGit('rev-parse', '--verify', `${ref}^{commit}`)) continue;
    const mb = tryGit('merge-base', 'HEAD', ref);
    if (mb) return mb;
  }
  return null;
}
/** `node replay-hash-check.mjs --print` を dir で回して、ハッシュを受け取る */
function hashesIn(dir) {
  const script = join(dir, 'tools', 'sim-harness', 'replay-hash-check.mjs');
  const source = readFileSync(script, 'utf8');
  // ⚠ 記録のファイルで比べていた頃のコミットには `--print` が無い。`--update` で書かせて読む（年度更新ぶんも回るので重い）
  const old = !source.includes("'--print'");
  const r = spawnSync(process.execPath, [script, ...(old ? ['--update'] : ['--print', ...(YEAR ? ['--year'] : [])])], {
    cwd: dir,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (r.status !== 0) throw new Error(`比べる相手で回せなかった（${dir}）:\n${(r.stdout || '').slice(-2000)}${(r.stderr || '').slice(-2000)}`);
  if (old) return JSON.parse(readFileSync(join(dir, 'tools', 'sim-harness', 'replay-hashes.json'), 'utf8'));
  const line = r.stdout.split('\n').find((l) => l.startsWith(MARK));
  return JSON.parse(line.slice(MARK.length));
}

// ── 比べる（既定）: 今の作業ツリーと比べる相手を、どちらも `--print` で回す ──────────
if (!PRINT) {
  const base = resolveBase();
  if (!base) {
    console.log('比べる相手が見つからない（ice-north の main を upstream/main か ice/main として取ってくるか、--base を付ける）');
    process.exit(STRICT ? 1 : 0);
  }
  const head = tryGit('rev-parse', 'HEAD');
  const dirty = !!tryGit('status', '--porcelain', '--untracked-files=no');
  if (base === head && !dirty) {
    console.log(`比べる相手（${base.slice(0, 8)}）が今と同じなので比べない`);
    process.exit(0);
  }
  console.log(`今の作業ツリーと ${base.slice(0, 8)} を固定の種で回して比べる${YEAR ? '（年度更新まで）' : ''}`);
  const now = hashesIn(ROOT);
  const dir = mkdtempSync(join(tmpdir(), 'replay-base-'));
  let then;
  try {
    git('worktree', 'add', '--detach', dir, base);
    symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'), 'dir');
    then = hashesIn(dir);
  } finally {
    tryGit('worktree', 'remove', '--force', dir);
    rmSync(dir, { recursive: true, force: true });
  }
  const keys = Object.keys(now);
  const changed = keys.filter((k) => then[k] !== now[k]);
  for (const k of keys) console.log(`  ${changed.includes(k) ? '✗' : '✓'} ${k}: ${then[k] || '(無し)'} → ${now[k]}`);
  if (!changed.length) {
    console.log(`\n✓ 固定の種で回した結果が ${base.slice(0, 8)} と同じ`);
    process.exit(0);
  }
  if (STRICT) {
    console.log(`\n✗ 固定の種で回した結果が ${base.slice(0, 8)} と違う。動きを変えない整理なら、どこかで乱数の順か計算が変わっている。`);
    process.exit(1);
  }
  const msg = `固定の種で回した結果が ${base.slice(0, 8)} と違う（${changed.join('・')}）。狙って動きを変えたならこのまま。整理のつもりなら原因を探す`;
  console.log(`\n△ ${msg}`);
  if (process.env.GITHUB_ACTIONS) console.log(`::notice title=replay-hash-check::${msg}`);
  process.exit(0);
}

/** キーの並びを揃えた JSON（オブジェクトのキーの入る順が変わっただけでハッシュが変わらないように） */
function stable(value) {
  // Map・Set は中身を並べる（そのままだと自分のキーが無く、どれも {} になって変化を見落とす）
  if (value instanceof Map) return `Map${stable([...value].sort((a, b) => (String(a[0]) < String(b[0]) ? -1 : 1)))}`;
  if (value instanceof Set) return `Set${stable([...value].map(stable).sort())}`;
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .filter((k) => value[k] !== undefined && typeof value[k] !== 'function')
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(value[k])}`)
      .join(',')}}`;
  }
  if (typeof value === 'number' && !Number.isFinite(value)) return JSON.stringify(String(value));
  return JSON.stringify(value) ?? 'null';
}
const hash = (value) => createHash('sha256').update(stable(value)).digest('hex').slice(0, 16);

const results = {};

// ── 一人用の自動試合 ─────────────────────────────
{
  const t0 = Date.now();
  quiet(() =>
    withSeededRandom(20261123, () => {
      const names = buildLeague(6, 28, 1);
      runSeason(names, 120);
      results.game = hash(names.map((n) => [n, TEAMS_DATA[n].players]));
    }),
  );
  console.log(`  game   ${results.game}（${((Date.now() - t0) / 1000).toFixed(1)}秒）`);
}

// ── オンラインのリーグ ───────────────────────────
// ⚠ 時刻は固定して渡す（`now` を引数で受けるので、壁時計に左右されない）
const ADMIN = 'a';
let now = new Date('2026-10-28T00:00:00Z');
const league = quiet(() =>
  createLeague({ seed: 20261123, members: [{ userId: 'a' }, { userId: 'b' }], now: now.toISOString() }),
);
const startYear = league.season.year;
const step = (i) => {
  if (league.status === 'waiting' && league.phase) {
    const phase = league.phase;
    for (const m of league.members) {
      // 先の人の提出で手続きが閉じたら、残りの人は出さない
      if (league.phase?.id !== phase.id) break;
      quiet(() =>
        submitPhase(league, m.userId, { phaseId: phase.id, plan: defaultPhasePlan(league, m.teamName), ready: true }, now.toISOString()),
      );
    }
    if (league.phase?.id === phase.id && league.status === 'waiting')
      throw new Error(`手続き ${phase.kind} が進まない`);
    return;
  }
  now = new Date(now.getTime() + 4 * 3600000);
  quiet(() => advanceLeagueDay(league, `replay:${i}`, now.toISOString()));
  // ⚠ 止まったリーグを進め続けても結果は毎回同じになる（壊れたまま記録と一致しうる）ので、ここで落とす
  if (league.status === 'error' || league.error)
    throw new Error(`リーグが止まった（${i}回目）: ${league.error?.message || league.error}`);
};
const onlineHash = () => {
  const bundle = { league, sessions: { a: {}, b: {} } };
  const views = league.members.map((m) => quiet(() => projectLeague(bundle, m.userId, null, ADMIN)));
  // 保存のときの作り方（リーグ全体で同じ部分を使い回す。`createViewShared`）でも、1人ずつ作ったのと同じになるか
  const shared = createViewShared();
  const sharedViews = league.members.map((m) => quiet(() => projectLeague(bundle, m.userId, null, ADMIN, shared)));
  if (stable(sharedViews) !== stable(views)) {
    console.log('  ✗ 使い回して作ったビューが、1人ずつ作ったビューと違う');
    process.exit(1);
  }
  return hash({ league, views });
};
{
  const t0 = Date.now();
  for (let i = 0; i < 40; i += 1) step(i);
  results.online = onlineHash();
  console.log(`  online ${results.online}（${((Date.now() - t0) / 1000).toFixed(1)}秒・${league.season.currentDate.month}/${league.season.currentDate.day}）`);
}
if (YEAR) {
  const t0 = Date.now();
  let i = 40;
  // 次の年に入り、その年の最初の試合が済むまで
  while (!(league.season.year > startYear && league.season.results.length > 0)) {
    step(i);
    i += 1;
    if (i > 5000) throw new Error('年度更新まで進まない');
  }
  results.year = onlineHash();
  console.log(`  year   ${results.year}（${((Date.now() - t0) / 1000).toFixed(1)}秒・${i}回）`);
}

console.log(`${MARK}${JSON.stringify(results)}`);
