// 検査をまとめて、CPU の数だけ同時に走らせる。
//
//   node tools/sim-harness/run-checks.mjs quick    # 普段の作業向け（約30秒）
//   node tools/sim-harness/run-checks.mjs check    # コミット前・CI（全部。progression は除く）
//   node tools/sim-harness/run-checks.mjs full     # check ＋ progression
//   node tools/sim-harness/run-checks.mjs online   # オンライン版の検査だけ
//   node tools/sim-harness/run-checks.mjs online-ui  # オンラインの画面検査（dist を開く。サーバー不要。先に npm run build）
//   node tools/sim-harness/run-checks.mjs check --serial   # 1本ずつ（出力を追いたいとき）
//   node tools/sim-harness/run-checks.mjs check -j 2       # 同時に走らせる数を決める
//   node tools/sim-harness/run-checks.mjs check --shard 1/2  # 2台に分けたうちの1台目の分だけ（CI 用）
//   node tools/sim-harness/run-checks.mjs season-check online-parity-check  # 名前で選ぶ（DIST_UI の画面検査も）
//
// 各検査は別プロセスで動くので、互いの TEAMS_DATA などは混ざらない。出力は検査ごとに
// ためておき、落ちた検査の分だけ最後にそのまま出す。最後に所要時間の一覧を出す。
//
// ⚠ 検査を足すときは CHECKS に1行足す。`group` が 'quick' のものは quick・check・full の
//    すべてで走る。`slow` は時間の目安（秒）で、重い順に先に始めると全体が早く終わる。
//    実測し直したら書き換えてよい（合否には使わない）。
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const harness = (name) => join('tools', 'sim-harness', `${name}.mjs`);

// group: quick（軽い・毎回）/ check（重い・コミット前）/ full（さらに重い）
const CHECKS = [
  { name: 'lint', group: 'quick', slow: 10, args: ['node_modules/eslint/bin/eslint.js', 'src', 'server', 'api', 'tools', '--quiet'] },
  { name: 'scope-check', group: 'quick', slow: 3 },
  { name: 'save-check', group: 'quick', slow: 4 },
  { name: 'review-check', group: 'quick', slow: 1 },
  { name: 'oneplayer-fix-check', group: 'quick', slow: 20 },
  // 采配の試合が自動の試合の正本（1球・CPU の采配）で動く
  { name: 'managed-game-check', group: 'quick', slow: 2 },
  // 一人用の新聞1面の材料（連勝の数え方）
  { name: 'solo-newspaper-check', group: 'quick', slow: 1 },
  // オンラインの新聞の4面「スカウト面」（長所・課題・評価の重さの表、面の作り方）
  { name: 'online-scout-page-check', group: 'quick', slow: 1 },
  { name: 'sim-integrity-check', group: 'quick', slow: 4 },
  { name: 'season-check', group: 'quick', slow: 8 },
  { name: 'draft-check', group: 'quick', slow: 8 },
  { name: 'tryout-candidates-check', group: 'check', slow: 5 },
  { name: 'bracket-check', group: 'quick', slow: 2 },
  { name: 'contract-scope-check', group: 'quick', slow: 2 },
  { name: 'pool-leak-check', group: 'quick', slow: 2 },
  { name: 'base-state-check', group: 'quick', slow: 1 },
  // 安打の打席で走者が消えない・三塁打の打者が三塁に残る（自動試合）
  { name: 'runner-count-check', group: 'quick', slow: 3 },
  { name: 'bunt-check', group: 'quick', slow: 1 },
  { name: 'growth-cap-check', group: 'quick', slow: 1 },
  // 自然成長（表示＝実際・係数1.0で平均+1・衰え始めの年齢・衰えの緩さ）
  { name: 'natural-growth-check', group: 'quick', slow: 6 },
  // 打撃フォーム（オープン/スクエア/クローズ）と体格が内外角の得手不得手を動かす
  { name: 'batter-stance-check', group: 'quick', slow: 2 },
  // 高さと球種の噛み合い（高めの速球は振らせて当てさせない・低めの速球は手が出ない）
  { name: 'pitch-height-check', group: 'quick', slow: 1 },
  // 重い球（生まれつきの低回転。付ける線・効き目・移行）
  { name: 'heavy-ball-check', group: 'quick', slow: 3 },
  { name: 'doc-check', group: 'quick', slow: 1 },
  // アプリが写している Web 版のファイルが android.yml の paths に入っているか（足し忘れで写しが古いまま残った）
  { name: 'app-paths-check', group: 'quick', slow: 1 },
  // 社会人・独立の最初の名簿に投手が4人以上いるか（投手0人で試合が壊れた）
  { name: 'corporate-roster-check', group: 'quick', slow: 1 },
  // オンラインの見た目のファイルを順番どおりに全部読む・幅の境目は決めた値だけ
  { name: 'online-css-check', group: 'quick', online: true, slow: 1 },
  { name: 'online-config-check', group: 'quick', online: true, slow: 1 },
  { name: 'online-pyramid-check', group: 'quick', online: true, slow: 1 },
  { name: 'online-membership-check', group: 'quick', online: true, slow: 1 },
  { name: 'online-panels-render-check', group: 'quick', online: true, slow: 3 },
  { name: 'online-core-check', group: 'quick', online: true, slow: 3 },
  { name: 'online-boundary-check', group: 'quick', online: true, slow: 1 },
  { name: 'online-auth-check', group: 'quick', online: true, slow: 1 },
  { name: 'online-invite-check', group: 'quick', online: true, slow: 1 },
  { name: 'online-clock-check', group: 'quick', online: true, slow: 1 },
  { name: 'online-edit-conflict-check', group: 'quick', online: true, slow: 1 },
  { name: 'online-label-check', group: 'quick', online: true, slow: 1 },
  { name: 'online-inning-plays-check', group: 'check', online: true, slow: 3 },
  // 試合結果の図（打席ごとのマス目・打球図）の数の答え合わせ（先方 Issue #23）
  { name: 'online-game-charts-check', group: 'check', online: true, slow: 3 },
  // 順位の推移グラフの右端が今の順位表と一致するか（先方 Issue #26 の5）
  { name: 'online-standings-trend-check', group: 'check', online: true, slow: 3 },
  { name: 'online-ability-help-check', group: 'quick', online: true, slow: 1 },
  { name: 'online-read-cache-check', group: 'quick', online: true, slow: 1 },
  { name: 'online-stats-view-check', group: 'quick', online: true, slow: 1 },
  { name: 'online-lineup-board-check', group: 'quick', online: true, slow: 1 },
  { name: 'solo-lineup-board-check', group: 'quick', slow: 1 },
  { name: 'solo-pitching-board-check', group: 'quick', slow: 1 },
  { name: 'online-pitching-board-check', group: 'quick', online: true, slow: 1 },
  { name: 'online-stove-check', group: 'quick', online: true, slow: 1 },
  { name: 'online-contract-table-check', group: 'quick', online: true, slow: 1 },
  { name: 'online-camp-target-check', group: 'quick', online: true, slow: 6 },
  { name: 'online-owner-five-check', group: 'quick', online: true, slow: 2 },
  { name: 'online-owner-extra-check', group: 'quick', online: true, slow: 1 },
  { name: 'online-history-analysis-check', group: 'quick', online: true, slow: 1 },
  // 新しい見た目: 土地・愛称の表、12球団で色と字が重ならない、年齢で顔が変わらない
  { name: 'online-look-check', group: 'quick', online: true, slow: 1 },
  // 球団ロゴ（絵の表と絵の形の突き合わせ・型どおりのロゴが保存できる・保存の確かめ・ビュー）
  { name: 'online-logo-check', group: 'quick', online: true, slow: 15 },
  // 動きで見る: 走者の行き先の割り当てと軌跡（本物の試合の全打席）
  { name: 'online-motion-check', group: 'quick', online: true, slow: 19 },
  { name: 'online-migration-check', group: 'check', online: true, slow: 21 },
  { name: 'online-join-check', group: 'check', online: true, slow: 9 },
  { name: 'online-deadline-check', group: 'check', online: true, slow: 85 },
  { name: 'online-testmode-check', group: 'check', online: true, slow: 60 },
  { name: 'online-tick-health-check', group: 'quick', online: true, slow: 5 },
  // サーバーの処理時間の記録と「処理の時間」の表示（監査 2026-12-04 B4）
  { name: 'online-timings-check', group: 'quick', online: true, slow: 2 },
  // 画面のエラー（送る係の上限・サーバーのまとめと上限・管理者だけ・本番の1列）
  { name: 'online-client-error-check', group: 'quick', online: true, slow: 3 },
  { name: 'online-lineup-port-check', group: 'check', online: true, slow: 16 },
  { name: 'online-tryout-plan-check', group: 'check', online: true, slow: 30 },
  { name: 'online-pack-check', group: 'check', online: true, slow: 45 },
  { name: 'online-board-check', group: 'check', online: true, slow: 85 },
  { name: 'online-camp-check', group: 'check', online: true, slow: 165 },
  { name: 'online-trade-check', group: 'check', online: true, slow: 120 },
  { name: 'online-convert-check', group: 'check', online: true, slow: 30 },
  { name: 'online-two-way-check', group: 'check', online: true, slow: 15 },
  { name: 'online-catcher-rotation-check', group: 'check', online: true, slow: 12 },
  { name: 'online-rest-swap-check', group: 'check', online: true, slow: 15 },
  { name: 'online-parity-check', group: 'check', online: true, slow: 75 },
  { name: 'online-fatigue-check', group: 'check', online: true, slow: 130 },
  { name: 'online-cpu-trade-check', group: 'check', online: true, slow: 200 },
  { name: 'online-service-check', group: 'check', online: true, slow: 55 },
  { name: 'online-storage-check', group: 'check', online: true, slow: 3 },
  { name: 'online-parts-check', group: 'check', online: true, slow: 45 },
  { name: 'online-past-games-check', group: 'check', online: true, slow: 200 },
  // 軽い読みで今季の試合の塊を読まない（保存の時の要約で答える）。要約で作った答えが試合から作ったものと同じか（監査23 判断2）
  { name: 'online-light-games-check', group: 'check', online: true, slow: 50 },
  { name: 'online-roster-recovery-check', group: 'check', online: true, slow: 27 },
  // 自由契約の選手（シーズン中の獲得・CPU の補充・その年のトレードの値段・自主トレ。先方要望 #18）
  { name: 'online-free-agent-check', group: 'check', online: true, slow: 14 },
  { name: 'online-snapshot-check', group: 'check', online: true, slow: 8 },
  { name: 'online-records-check', group: 'check', online: true, slow: 52 },
  // プロ野球への道（年0〜3人の指名・ご褒美・球団史とリーグ記録）
  { name: 'online-pro-draft-check', group: 'check', online: true, slow: 15 },
  { name: 'online-team-face-check', group: 'check', online: true, slow: 5 },
  // 年代記（節目・引退・裏の大会・マジック・球団史）。1年を通して進める
  { name: 'online-chronicle-check', group: 'check', online: true, slow: 130 },
  // 球団名を変えたあとに変える前の名前（と内部名）が保存・ビュー・Web の画面に残らない（1年を通して進める）
  { name: 'online-rename-check', group: 'check', online: true, slow: 95 },
  { name: 'online-owner-draft-five-check', group: 'check', online: true, slow: 165 },
  { name: 'online-staff-moves-check', group: 'check', online: true, slow: 150 },
  // 編成会議は1日に2球団まで（開幕日・区切りに全員の番が重なっても1日の進行が重くならない）
  { name: 'online-staff-report-check', group: 'check', online: true, slow: 20 },
  // 指導者（監督・コーチ）。種・任せ方・人事・40年の入れ替わり・1年を通して翌年のキャンプまで
  { name: 'online-coach-check', group: 'check', online: true, slow: 200 },
  // 監督の方針を球団の行動に（球団の穴・育成の的を数年続ける・球団の状況から時間軸。先方要望 #6・#7）
  { name: 'online-vision-check', group: 'check', online: true, slow: 6 },
  // アプリが読む項目（mobile/tools/view-contract.mjs）が本物のサーバーの答えにあるか。開幕直後だけ（約20秒）
  { name: 'online-view-contract-check', group: 'check', online: true, slow: 22 },
  // 軽いビュー（lite=1）と開いたときに取りに行く部分（viewPart）。通算・能力ランキング・全国紙（約35秒。src/online/viewParts.js）
  { name: 'online-view-parts-check', group: 'check', online: true, slow: 35 },
  // 人どうしの関わり（ひとこと・取引の記録・おるすばん・予告先発・練習試合・得点経過）
  { name: 'online-social-check', group: 'check', online: true, slow: 125 },
  { name: 'progression-check', group: 'full', slow: 38 },
  // 同じものを年度更新のあとのキャンプまで進めて、時期の項目も（約80秒）。CI は check.yml の online-season ジョブで回す
  {
    name: 'online-view-contract-check-year',
    group: 'full',
    online: true,
    slow: 80,
    args: [harness('online-view-contract-check'), '--year'],
  },
  // アプリの共通部（mobile/shared）に写した表と計算の期待値が、Web 版と食い違っていないか（どれも0.2秒未満）。
  // ⚠ 写し元（src/）だけを変えたときに気づくため、mobile を触らなくても毎回回す（android.yml は paths で絞っている）
  ...['gen-tables', 'expect-logic', 'expect-social', 'expect-chronicle', 'expect-paper', 'expect-look', 'expect-stats'].map((tool) => ({
    name: `app-${tool}`,
    group: 'quick',
    slow: 1,
    args: [join('mobile', 'tools', `${tool}.mjs`), '--check'],
  })),
];

// オンラインの画面検査のうち、オンラインの配布HTML（dist/online.html）を開くだけでサーバーが要らないもの。
// `online-ui` で1本ずつ回す（ブラウザを開くので同時に走らせない）。1本落ちても残りは回し、
// 最後にまとめて落ちたものを出す。CI の ui ジョブもこれを呼ぶ（`check:online:dist-ui`）。
// ⚠ 画面検査を足したら、サーバーが要らないならここ、要るなら SEPARATE に足す
const DIST_UI = [
  { name: 'online-dist-split-check', slow: 1 }, // 一人用とオンラインの配布HTMLが分かれているか（ブラウザ不要）
  { name: 'online-lineup-board-ui-check', slow: 25 }, // check:online:lineup-ui
  { name: 'online-mobile-lineup-ui-check', slow: 20 }, // check:online:mobile-lineup-ui
  { name: 'online-trade-ui-check', slow: 35 }, // check:online:trade-ui
  { name: 'online-join-ui-check', slow: 15 }, // check:online:join-ui
  { name: 'online-staff-ui-check', slow: 10 }, // check:online:staff-ui
  { name: 'online-auth-ui-check', slow: 6 }, // check:online:auth-ui
  { name: 'online-invite-ui-check', slow: 8 }, // check:online:invite-ui
  { name: 'online-edit-ui-check', slow: 10 }, // check:online:edit-ui
  { name: 'online-label-ui-check', slow: 17 }, // check:online:label-ui
  { name: 'online-replay-ui-check', slow: 21 }, // check:online:replay-ui
  { name: 'online-mobile-gameplay-ui-check', slow: 33 }, // check:online:mobile-gameplay-ui
  { name: 'online-paper-ui-check', slow: 12 }, // check:online:paper-ui
  { name: 'online-look-ui-check', slow: 20 }, // check:online:look-ui
  { name: 'online-logo-ui-check', slow: 20 }, // check:online:logo-ui
];

// ここに無い *-check.mjs は、別の手順で回すもの。サーバーやブラウザが要る通し検査と、
// 長くかかる通年検査（CI では別の手順・ジョブ）。
const SEPARATE = [
  // check:replay（固定の種で回した結果を main との分かれ目と比べる。比べる相手も回すので約1分半。
  // CI は check.yml の replay ジョブ。整理の PR だけ違ったら落とす）
  'replay-hash-check',
  'online-engine-check', // check:online:season
  'online-size-budget-check', // check:online:size（保存とビューの大きさの上限。1年と少し進めるので約3分）
  'online-ui-check', // check:online:ui（開発サーバー2つが要る）
  'singleplayer-ui-check', // check:ui
  'managed-game-ui-check', // check:ui:managed（一人用の采配の試合を2試合通す）
  'singleplayer-yearend-ui-check', // check:ui:yearend（5モードで1年目のオフから2年目の開幕まで）
];

const LEVEL = { quick: 0, check: 1, full: 2 };

// 検査を足したのに CHECKS へ書き忘れると、誰も回さないまま腐る。ここで止める。
function assertAllListed() {
  const known = new Set([...CHECKS.map((c) => c.name), ...DIST_UI.map((c) => c.name), ...SEPARATE]);
  const missing = readdirSync(join(root, 'tools', 'sim-harness'))
    .filter((f) => f.endsWith('-check.mjs'))
    .map((f) => f.replace(/\.mjs$/, ''))
    .filter((name) => !known.has(name));
  if (missing.length) {
    console.error(`run-checks.mjs の CHECKS か SEPARATE に載っていない検査があります: ${missing.join(', ')}`);
    process.exit(2);
  }
}

function parseArgs(argv) {
  const opts = { jobs: null, names: [], preset: null, shard: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--serial') opts.jobs = 1;
    else if (a === '-j' || a === '--jobs') opts.jobs = Math.max(1, Number(argv[++i]) || 1);
    else if (a === '--shard') {
      const m = /^(\d+)\/(\d+)$/.exec(argv[++i] ?? '');
      if (!m || +m[1] < 1 || +m[1] > +m[2]) {
        console.error('--shard は 1/2 のように「何台目/何台」で指定する');
        process.exit(2);
      }
      opts.shard = { index: +m[1], count: +m[2] };
    } else if (a in LEVEL || a === 'online' || a === 'online-ui') opts.preset = a;
    else opts.names.push(a);
  }
  // 画面検査はブラウザを開くので、指定が無ければ1本ずつ（名前で選んだときも、画面検査が混ざれば）
  const ui = opts.preset === 'online-ui' || opts.names.some((n) => DIST_UI.some((c) => c.name === n));
  opts.jobs ??= ui ? 1 : availableParallelism();
  if (process.env.SIM_HARNESS_JOBS)
    opts.jobs = Math.max(1, Number(process.env.SIM_HARNESS_JOBS) || 1);
  return opts;
}

function select({ preset, names }) {
  if (names.length) {
    // 画面検査（DIST_UI）も名前で選べる（混ざれば1本ずつ走る。parseArgs）
    const all = [...CHECKS, ...DIST_UI];
    const unknown = names.filter((n) => !all.some((c) => c.name === n));
    if (unknown.length) {
      console.error(`知らない検査: ${unknown.join(', ')}`);
      console.error(`使える名前: ${all.map((c) => c.name).join(', ')}`);
      process.exit(2);
    }
    return all.filter((c) => names.includes(c.name));
  }
  if (preset === 'online') return CHECKS.filter((c) => c.online);
  if (preset === 'online-ui') return DIST_UI;
  const level = LEVEL[preset ?? 'check'];
  return CHECKS.filter((c) => LEVEL[c.group] <= level);
}

// 検査を `slow` の合計がなるべく揃うように count 台へ分け、index 台目の分を返す。
// 重い順に「いま合計がいちばん軽い台」へ配るので、同じ一覧なら毎回同じ分け方になる。
function shardOf(checks, { index, count }) {
  const loads = Array.from({ length: count }, () => ({ total: 0, checks: [] }));
  for (const check of [...checks].sort((a, b) => b.slow - a.slow || a.name.localeCompare(b.name))) {
    const lightest = loads.reduce((m, l) => (l.total < m.total ? l : m));
    lightest.total += check.slow;
    lightest.checks.push(check);
  }
  return loads[index - 1].checks;
}

function run(check) {
  return new Promise((resolve) => {
    const started = Date.now();
    const args = check.args ?? [harness(check.name)];
    const child = spawn(process.execPath, args, {
      cwd: root,
      env: { ...process.env, FORCE_COLOR: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const chunks = [];
    child.stdout.on('data', (d) => chunks.push(d));
    child.stderr.on('data', (d) => chunks.push(d));
    child.on('close', (code, signal) => {
      resolve({
        ...check,
        ok: code === 0,
        code: code ?? signal,
        seconds: (Date.now() - started) / 1000,
        output: Buffer.concat(chunks).toString(),
      });
    });
  });
}

async function main() {
  assertAllListed();
  const opts = parseArgs(process.argv.slice(2));
  let checks = select(opts);
  if (opts.shard) {
    checks = shardOf(checks, opts.shard);
    console.log(`${opts.shard.count}台に分けたうちの${opts.shard.index}台目`);
  }
  checks.sort((a, b) => b.slow - a.slow);
  const jobs = Math.min(opts.jobs, checks.length);
  console.log(`検査 ${checks.length} 本を同時 ${jobs} 本で実行します`);
  const started = Date.now();
  const queue = [...checks];
  const results = [];
  const worker = async () => {
    while (queue.length) {
      const check = queue.shift();
      const result = await run(check);
      results.push(result);
      const mark = result.ok ? 'PASS' : 'FAIL';
      console.log(`  ${mark} ${result.name}（${result.seconds.toFixed(1)}秒）`);
      if (opts.jobs === 1 || !result.ok) process.stdout.write(indent(result.output));
    }
  };
  await Promise.all(Array.from({ length: jobs }, worker));

  const failed = results.filter((r) => !r.ok);
  const total = (Date.now() - started) / 1000;
  console.log('\n所要時間（長い順）');
  for (const r of [...results].sort((a, b) => b.seconds - a.seconds))
    console.log(`  ${r.seconds.toFixed(1).padStart(6)}秒  ${r.ok ? '  ' : '✗ '}${r.name}`);
  console.log(`\n全体 ${total.toFixed(1)}秒 / ${results.length - failed.length} PASS / ${failed.length} FAIL`);
  if (failed.length) {
    console.log(`落ちた検査: ${failed.map((r) => r.name).join(', ')}`);
    console.log('1本だけ回すには: node tools/sim-harness/run-checks.mjs <名前>');
    process.exit(1);
  }
}

const indent = (text) =>
  text
    .split('\n')
    .filter((line, i, all) => line || i < all.length - 1)
    .map((line) => `      ${line}\n`)
    .join('');

await main();
