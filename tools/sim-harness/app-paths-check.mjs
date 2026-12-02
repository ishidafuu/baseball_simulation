// アプリ（mobile/）が写している Web 版のファイルを変えたとき、アプリの CI（android.yml）が動くか。
//
// 【なぜ要るか】android.yml は `paths` で動く場面を絞っている。写し元の一覧を手で並べていたので、
//   写しを足しても一覧に足し忘れ、Web だけ直してアプリの写しが古いまま残った
//   （一覧への足し忘れは監査で2回直し、2026-12-01 の時点でもまだ32本漏れていた）。
//
// 【見るもの】
//   - アプリの Kotlin（mobile/**/*.kt）に出てくる
//     `src/…/x.js(x)` と、「Web 版 `x.js`」のようにファイル名だけ書いたもの
//   - それぞれが android.yml の push と pull_request の両方の `paths` に入っているか
//   - push と pull_request の `paths` が同じか（片方だけ直しやすい）
// ⚠ 一覧は直すときに並べ替えなくてよい。足りない物を足すだけ。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');

const walk = (dir, test) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return ['node_modules', 'build', '.gradle'].includes(e.name) ? [] : walk(p, test);
    return test(e.name) ? [p] : [];
  });

// Web 版のファイル（名前だけで書かれたものを引くため）
const webFiles = walk(path.join(ROOT, 'src'), (n) => /\.(js|jsx)$/.test(n)).map(rel);
const byBase = new Map();
for (const f of webFiles) {
  const base = path.posix.basename(f);
  byBase.set(base, [...(byBase.get(base) || []), f]);
}

// ⚠ mobile/tools/*.mjs（期待値の書き出し）は見ない。Web 版を直に読んで答えを作るので、
//    写し元を変えたら check の app-*（`--check`。mobile を触らなくても毎回回る）が気づく
const appFiles = walk(path.join(ROOT, 'mobile'), (n) => n.endsWith('.kt'));
const referenced = new Map(); // web file → 最初に出てきたアプリのファイル
const note = (file, from) => {
  if (!referenced.has(file)) referenced.set(file, rel(from));
};
for (const file of appFiles) {
  const text = fs.readFileSync(file, 'utf8');
  for (const m of text.matchAll(/src\/[A-Za-z0-9_/]+\.jsx?/g)) {
    if (webFiles.includes(m[0])) note(m[0], file);
  }
  // 「Web 版 `contractTable.js`」「Web 版の `YearSummary.jsx`」のように名前だけのもの
  for (const m of text.matchAll(/Web 版\S*\s*`([A-Za-z0-9_]+\.jsx?)`/g)) {
    const hits = byBase.get(m[1]) || [];
    if (hits.length === 1) note(hits[0], file);
  }
}

// android.yml の push と pull_request の paths（このファイルの書き方だけ読めればよい）
const yml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'android.yml'), 'utf8');
function pathsOf(event) {
  const lines = yml.split('\n');
  const start = lines.findIndex((l) => l === `  ${event}:`);
  if (start < 0) throw new Error(`android.yml に ${event}: が無い`);
  const out = [];
  let inPaths = false;
  for (const line of lines.slice(start + 1)) {
    if (/^ {2}\S/.test(line) || /^\S/.test(line)) break;
    if (/^ {4}paths:/.test(line)) {
      inPaths = true;
      continue;
    }
    if (inPaths) {
      const m = line.match(/^ {6}- '([^']+)'/);
      if (m) out.push(m[1]);
      else if (/^ {4}\S/.test(line)) inPaths = false;
    }
  }
  return out;
}
const push = pathsOf('push');
const pr = pathsOf('pull_request');

const covered = (file, list) =>
  list.some((p) => (p.endsWith('/**') ? file.startsWith(p.slice(0, -2)) : p === file));

const problems = [];
const onlyPush = push.filter((p) => !pr.includes(p));
const onlyPr = pr.filter((p) => !push.includes(p));
if (onlyPush.length) problems.push(`push にだけある: ${onlyPush.join(', ')}`);
if (onlyPr.length) problems.push(`pull_request にだけある: ${onlyPr.join(', ')}`);
const missing = [...referenced].filter(([file]) => !covered(file, push) || !covered(file, pr));
for (const [file, from] of missing)
  problems.push(`  - '${file}'（${from} が写している）`);
// 一覧にあるのに src に無い（名前を変えた・消した）
for (const p of push)
  if (p.startsWith('src/') && !p.endsWith('/**') && !webFiles.includes(p))
    problems.push(`android.yml の paths にある ${p} が src に無い`);

if (problems.length) {
  console.error('アプリが写している Web 版のファイルが、android.yml の paths（push と pull_request の両方）に入っていない:');
  for (const p of problems) console.error(p);
  console.error('→ android.yml の push と pull_request の paths に足す');
  process.exit(1);
}
console.log(`アプリが写している Web 版のファイル ${referenced.size} 本は、どれも android.yml で動く`);
