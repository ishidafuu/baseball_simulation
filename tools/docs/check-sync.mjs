// ============================================================
// 説明書（docs/baseball/）が、遊ぶ人に見える変更に追いついているかを見る。
//
//   npm run docs:sync            # 合わせた版から HEAD までの、見える場所を変えたコミットの一覧
//   npm run docs:sync -- --count # 件数だけ（毎晩の自動チェックの報告用）
//   npm run docs:sync -- --mark  # 反映し終えたら、合わせた版を HEAD に進める（README の1行を書き直す。前の版より後のコミットだけ。戻すなら --force）
//
// 合わせた版は docs/baseball/README.md の頭の1行
//   合わせた版: main `<コミット>`（<日付>）
// にある。見える場所は下の VISIBLE（画面・遊びの決まり・アプリ）。検査・道具・文書だけの変更は数えない。
// どのコミットが説明書に効くかは人が読んで決める（一覧は候補）。
// あわせて、説明書の絵が無い・赤い枠の番号が絵のすぐ下の表に無い、も知らせる（終了コード1）。
// ============================================================
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const README = join(ROOT, 'docs', 'baseball', 'README.md');
const LINE = /合わせた版: main `([0-9a-f]{7,40})`（(\d{4}-\d{2}-\d{2})）/;

// 遊ぶ人に見えうる場所（画面・遊びの決まり・サーバーの進行・アプリ）
const VISIBLE = ['src', 'server', 'api', 'public', 'index.html', 'online.html', 'mobile/androidApp/src/main', 'mobile/shared/src'];
// その中でも見えない物（検査・検査用の期待値）
const HIDDEN = ['mobile/shared/src/jvmTest', 'mobile/shared/src/commonTest', 'mobile/androidApp/src/test', 'mobile/androidApp/src/androidTest'];

const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const has = (sha) => {
  try {
    git('cat-file', '-e', `${sha}^{commit}`);
    return true;
  } catch {
    return false;
  }
};

const text = readFileSync(README, 'utf8');
const m = text.match(LINE);
if (!m) {
  console.error('docs/baseball/README.md に「合わせた版: main `<コミット>`（<日付>）」の行がありません');
  process.exit(2);
}
const [, base, date] = m;
const args = process.argv.slice(2);

if (args.includes('--mark')) {
  const to = args[args.indexOf('--mark') + 1];
  const sha = git('rev-parse', '--short=8', to && !to.startsWith('--') ? to : 'HEAD');
  const day = git('log', '-1', '--format=%cs', sha);
  // ⚠ 前の版より後のコミットでなければ進めない（古い checkout・別の系統で流すと、合わせた版が後ろへ戻る。監査24）
  //    合わせた版が書き換えで消えた（HEAD の祖先でない）ときは比べようがないので止めない（main の上で付け直す道）
  const isAncestor = (a, b) => {
    try {
      git('merge-base', '--is-ancestor', a, b);
      return true;
    } catch {
      return false;
    }
  };
  if (has(base) && isAncestor(base, 'HEAD') && !isAncestor(base, sha) && !args.includes('--force')) {
    console.error(`${sha} は今の合わせた版 ${base} より後のコミットではない（古い checkout か別の系統）。進めない。本当に書くなら --force。`);
    process.exit(2);
  }
  // 作業ブランチの先頭を書くのはよい（PR はマージのコミットで入るので、同じコミットが main に残る）。
  // まとめて（squash）入れたり、push し直して書き換えたりすると消えるので、そのときは main の上で --mark し直す
  try {
    git('merge-base', '--is-ancestor', sha, 'origin/main');
  } catch {
    console.log(`⚠ ${sha} はまだ origin/main に無い。PR を squash せず、書き換えずに入れること（消えたら main の上で --mark し直す）。`);
  }
  writeFileSync(README, text.replace(LINE, `合わせた版: main \`${sha}\`（${day}）`));
  console.log(`合わせた版を ${base} → ${sha}（${day}）に進めました。README.md をコミットしてください。`);
  process.exit(0);
}

// 浅い clone（クラウドのセッション・CI）では合わせた版が手元に無いことがある。その日付から取り直す
// ⚠ 取り直すのは浅い clone のときだけ（全部ある clone で --shallow-since を流すと履歴が浅くなる）
if (!has(base) && git('rev-parse', '--is-shallow-repository') === 'true') {
  const since = new Date(Date.parse(date) - 3 * 86400000).toISOString().slice(0, 10);
  try {
    git('fetch', '--quiet', `--shallow-since=${since}`, 'origin');
  } catch {
    // 取れなければ下で知らせる
  }
}
if (!has(base)) {
  console.error(`合わせた版 ${base} が手元にありません（浅い clone なら \`git fetch --shallow-since=<その日付の数日前> origin\` で取ってから流す。全部ある clone なら書き違いか、消えたコミット）。`);
  process.exit(2);
}

// 説明書の中の食い違い: 絵のファイルが無い・赤い枠の番号が絵のすぐ下の表に無い
function lintPages() {
  const dir = join(ROOT, 'docs', 'baseball');
  const marks = readFileSync(join(dir, 'marks.tsv'), 'utf8')
    .split('\n')
    .filter((l) => l.trim() && !l.startsWith('#'))
    .slice(1)
    .map((l) => l.split('\t'));
  const problems = [];
  const used = new Set();
  for (const page of readdirSync(dir).filter((f) => f.endsWith('.md'))) {
    const lines = readFileSync(join(dir, page), 'utf8').split('\n');
    lines.forEach((line, i) => {
      const src = line.match(/!\[[^\]]*\]\((images\/[^)]+)\)/)?.[1];
      if (!src) return;
      if (!existsSync(join(dir, src))) problems.push(`${page}: 絵が無い ${src}`);
      // 絵の後の空行を飛ばし、続く表の行の番号を集める
      let j = i + 1;
      while (j < lines.length && !lines[j].trim()) j++;
      const numbers = new Set();
      for (; j < lines.length && lines[j].startsWith('|'); j++) numbers.add(lines[j].split('|')[1]?.trim());
      used.add(src);
      const mine = marks.filter(([file]) => `images/${file}` === src).map(([, no]) => no);
      for (const no of mine) if (!numbers.has(no)) problems.push(`${page}: ${src} の枠 ${no} が絵のすぐ下の表に無い`);
      // 逆向き: 表に番号があるのに枠が無い（見出しと --- の行は数字でないので外れる）
      if (mine.length)
        for (const no of numbers) if (/^\d+$/.test(no) && !mine.includes(no)) problems.push(`${page}: ${src} の表の ${no} に枠が無い（marks.tsv）`);
    });
  }
  for (const file of new Set(marks.map(([f]) => f)))
    if (!used.has(`images/${file}`)) problems.push(`marks.tsv: ${file} はどのページにも出ていない`);
  return problems;
}

// ⚠ 合わせた版が HEAD の祖先でない（作業ブランチの上で --mark した後に、そのブランチを書き換えた・squash で入れた）と、
//    base..HEAD に反映済みの変更の書き直し版が混ざって黙って多めに出る。知らせて、main の上で --mark し直すよう促す（監査24）
try {
  git('merge-base', '--is-ancestor', base, 'HEAD');
} catch {
  // stderr に出す（--count の stdout は数1つだけの約束）
  console.error(`⚠ 合わせた版 ${base} が HEAD の祖先にない（書き換えで消えた版）。下の一覧には反映済みの変更も混ざる。読んだら main の上で --mark し直す。`);
}
const pathspec = [...VISIBLE, ...HIDDEN.map((p) => `:(exclude)${p}`)];
const log = git('log', '--no-merges', '--format=%h%x09%cs%x09%s', `${base}..HEAD`, '--', ...pathspec);
const rows = log ? log.split('\n') : [];

const problems = lintPages();
if (args.includes('--count')) {
  for (const p of problems) console.error(`⚠ ${p}`);
  console.log(rows.length);
  process.exit(problems.length ? 1 : 0);
}
for (const p of problems) console.log(`⚠ ${p}`);
if (problems.length) process.exitCode = 1;
if (!rows.length) {
  console.log(`説明書は合わせた版 ${base}（${date}）から HEAD まで、見える変更なし。`);
  process.exit(process.exitCode ?? 0);
}
console.log(`合わせた版 ${base}（${date}）から HEAD までに、見える場所を変えたコミットが ${rows.length} 件:\n`);
for (const row of rows) {
  const [sha, day, subject] = row.split('\t');
  const files = git('show', '--format=', '--name-only', sha, '--', ...pathspec).split('\n').filter(Boolean);
  const where = [...new Set(files.map((f) => f.split('/').slice(0, f.startsWith('src/online') || f.startsWith('mobile') ? 3 : 2).join('/')))];
  console.log(`  ${sha} ${day} ${subject}\n      ${where.slice(0, 4).join('、')}${where.length > 4 ? ` ほか${where.length - 4}か所` : ''}`);
}
console.log('\n説明書に効く物を docs/baseball/ に書き（絵は npm run docs:shots で撮り直す）、終わったら npm run docs:sync -- --mark。');
