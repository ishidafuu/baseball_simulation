// ============================================================
// オンラインの見た目のファイル（`src/online/online.css` と `src/online/styles/`）の決まりを確かめる
//
// 【なぜ必要か】
// もとは 8,800行の1枚で、上から順に書き足してきた。画面ごとのファイルに分けたあとも
// **読み込む順番が見た目を決める**（同じ強さの指定は後が勝つ）ので、次を機械で守る。
//   1. online.css は `@import` だけ。styles/ のファイルを番号順に、1つずつ全部読む
//      （足したファイルの読み忘れ・番号の入れ替わり・二重の読み込みを止める）
//   2. 各ファイルの `{` `}` が閉じている（ルールの途中で切ると、続きのファイルが丸ごと効かない）
//   3. 画面の幅の境目は online.css の冒頭に書いた値だけ（境目がばらばらに増えるのを止める）
// ============================================================

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const DIR = new URL('../../src/online', import.meta.url).pathname;
const STYLES = join(DIR, 'styles');
// ⚠ 増やすなら online.css の冒頭の一覧にも理由を書く
const WIDTHS = new Set([370, 560, 640, 767, 768, 1100, 1101, 1279, 1360, 1399]);
const HEIGHTS = new Set([900]);

let failed = 0;
const fail = (msg) => {
  failed += 1;
  console.error(`  ✗ ${msg}`);
};
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));

// 1. 読み込みの並び
const index = readFileSync(join(DIR, 'online.css'), 'utf8');
const imports = [];
for (const raw of stripComments(index).split('\n')) {
  const line = raw.trim();
  if (!line) continue;
  const m = /^@import '\.\/styles\/([^']+)';$/.exec(line);
  if (m) imports.push(m[1]);
  else fail(`online.css に @import 以外の指定がある（styles/ のどれかに入れる）: ${line.slice(0, 60)}`);
}
const files = readdirSync(STYLES)
  .filter((f) => f.endsWith('.css'))
  .sort();
if (JSON.stringify(imports) !== JSON.stringify(files)) {
  fail(`online.css の @import が styles/ のファイルと番号順で一致しない\n    読む: ${imports.join(', ')}\n    ある: ${files.join(', ')}`);
}
files.forEach((f, i) => {
  if (!f.startsWith(`${String(i + 1).padStart(2, '0')}-`)) fail(`styles/${f} の番号が抜けている・重なっている（${i + 1} 番目）`);
});

// 2・3. ファイルごとの中身
for (const f of files) {
  const css = stripComments(readFileSync(join(STYLES, f), 'utf8')).replace(/(["'])(?:\\.|(?!\1).)*\1/g, '""');
  let depth = 0;
  for (const ch of css) {
    if (ch === '{') depth += 1;
    else if (ch === '}' && --depth < 0) break;
  }
  if (depth !== 0) fail(`styles/${f} の { } が閉じていない（${depth}）`);
  for (const [, kind, px] of css.matchAll(/@media[^{]*?\((max-width|min-width|max-height|min-height)\s*:\s*(\d+)px\)/g)) {
    const allowed = kind.endsWith('width') ? WIDTHS : HEIGHTS;
    if (!allowed.has(Number(px))) fail(`styles/${f}: 一覧に無い境目 (${kind}: ${px}px)。いまの値に寄せるか、online.css の冒頭と WIDTHS に理由とともに足す`);
  }
}

if (failed) {
  console.error(`online-css-check: ${failed} 件`);
  process.exit(1);
}
console.log(`online-css-check: OK（${files.length} ファイル）`);
