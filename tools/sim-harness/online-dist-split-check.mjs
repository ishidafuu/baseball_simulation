// 配布HTMLが一人用（dist/index.html）とオンライン（dist/online.html）に分かれているかの検査（監査22 B2）。
// サーバー・ブラウザ不要（先に `npm run build`）。
//
// - オンラインに一人用の選手名の表（`src/data/playerNames.js`）が入っていない
// - オンラインに一人用の画面（日程画面。`src/components/dateProgress/`）が入っていない
// - 一人用にオンラインの入口（`OnlineApp.jsx`）が入っていない
// - オンラインの配布HTMLが上限より小さい（分ける前は1枚で 3.39MB、分けて 1.33MB）
//
// ⚠ 上限で落ちたら、オンラインの画面が一人用の大きなもの（選手名の表・一人用の画面・試合の計算）を
//    import していないかを先に見る。オンラインの画面が増えて素直に大きくなったのなら上限を上げる。
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';

const dist = (name) => new URL(`../../dist/${name}`, import.meta.url);
const LIMIT = 1_700_000;

const [solo, online] = await Promise.all([readFile(dist('index.html'), 'utf8'), readFile(dist('online.html'), 'utf8')]);
const { size } = await stat(dist('online.html'));

// 選手名の表の先頭（佐藤 1.671）。オンラインは名前を表から作らない（サーバーが作ったものを読む）。
// ⚠ `src/online/coaches.js` は表の関数を import しているが、使う所が無く削られている（ここで見張る）
const NAMES = /name:"佐藤",weight:1\.671\b/;
assert.match(solo, NAMES, '一人用に選手名の表が無い（表の先頭や書き出しの形が変わったなら、この検査の印を直す）');
assert.doesNotMatch(online, NAMES, 'オンラインの配布HTMLに一人用の選手名の表が入った');
// 一人用の画面（日程画面の欄の印）。CLAUDE.md の「一人用の画面を import しない」はここで見る（監査23）
const SOLO_SCREEN = 'other-worlds';
assert.ok(solo.includes(SOLO_SCREEN), '一人用に日程画面の印が無い（印の data-testid が変わったなら、この検査の印を直す）');
assert.ok(!online.includes(SOLO_SCREEN), 'オンラインの配布HTMLに一人用の日程画面が入った');
// オンラインの入口にだけある文
assert.ok(online.includes('進行が止まっています'), 'オンラインの配布HTMLにオンラインの画面が無い');
assert.ok(!solo.includes('進行が止まっています'), '一人用の配布HTMLにオンラインの入口が入った');
assert.ok(size < LIMIT, `オンラインの配布HTMLが ${size} バイト（上限 ${LIMIT}）`);

console.log(`online-dist-split-check: OK（一人用 ${(Buffer.byteLength(solo) / 1e6).toFixed(2)}MB・オンライン ${(size / 1e6).toFixed(2)}MB）`);
