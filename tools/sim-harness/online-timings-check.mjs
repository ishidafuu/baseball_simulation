// サーバーの処理時間の記録（リーグ管理「自動進行の点検」の「処理の時間」）の検査。
//
// ⚠ 監査 2026-12-04（B4）: 本番では時間を測っておらず、毎日の自動進行が Vercel の上限（300秒）に
//    近づいても、打ち切られて止まるまで気づけなかった。公開のたびに時間を残し（`server/storage/timings.mjs`）、
//    点検の画面に出す（`src/online/serverTimings.js`・`ServerTimings.jsx`）。
//    ここでは ① 記録の積み方 ② まとめと判定 ③ 上限が vercel.json と同じ ④ サービスの経路
//    （定期処理は 'tick'、命令は命令の種類で残り、点検の返事に載る） ⑤ 画面の部品が描ける を見る。
//    本番の保存先（`views._timings` に載せる・占有で前の記録を受け取る）は online-storage-check。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { createStopwatch, pushTiming, TIMINGS_KEEP } from '../../server/storage/timings.mjs';
import {
  SERVER_TIME_LIMIT_SECONDS,
  summarizeTimings,
  timingVerdict,
  seconds,
  SAVE_WHAT,
} from '../../src/online/serverTimings.js';
import { createTestStore } from './lib/testStore.mjs';
import { LeagueService } from '../../server/leagueService.mjs';

const here = dirname(fileURLToPath(import.meta.url));

// --- ⓪ 命令の種類はどれも日本語で出す（名前のまま「convert」と出ていた。監査23） ---------
{
  const service = readFileSync(join(here, '../../server/leagueService.mjs'), 'utf8');
  const types = [...new Set([...service.matchAll(/command\.type === '(\w+)'/g)].map((m) => m[1]))];
  assert.ok(types.length >= 20, `前提: 命令の種類が読めない（${types.length}）`);
  const missing = types.filter((t) => !SAVE_WHAT[t]);
  assert.deepEqual(missing, [], `処理の時間の画面で名前のまま出る命令: ${missing.join('・')}（serverTimings.js の SAVE_WHAT に足す）`);
}

// --- ① 記録の積み方 -------------------------------------------------------
{
  let t = null;
  for (let i = 0; i < TIMINGS_KEEP + 5; i++)
    t = pushTiming(t, { at: `2026-12-04T00:${String(i).padStart(2, '0')}:00.000Z`, label: 'lineup', totalMs: i });
  assert.equal(t.save.length, TIMINGS_KEEP, '残す回数を超えて積んでいる');
  assert.equal(t.save[0].totalMs, TIMINGS_KEEP + 4, '新しい順になっていない');
  assert.deepEqual(t.tick, []);
  const before = JSON.stringify(t);
  const next = pushTiming(t, { at: 'x', label: 'tick', value: { advanced: true, autoResolved: [] }, totalMs: 5 });
  assert.equal(JSON.stringify(t), before, '前の記録を書き換えている');
  assert.equal(next.tick[0].what, 'phase');
  assert.equal(next.save.length, TIMINGS_KEEP, '別の種類の記録を消している');
  assert.ok(!('value' in next.tick[0]), '処理の返り値まで保存している');
  assert.equal(pushTiming(null, { at: 'x', label: 'tick', value: { advanced: true }, totalMs: 1 }).tick[0].what, 'day');
  assert.equal(pushTiming(null, { at: 'x', label: 'tick', value: { advanced: false }, totalMs: 1 }).tick[0].what, 'other');
  // ログイン・在席・ログアウト・招待は残さない（前の記録をそのまま返す）
  for (const label of ['login', 'presence', 'logout', 'invite'])
    assert.equal(pushTiming(next, { at: 'x', label, totalMs: 1 }), next, `${label} まで残している`);
  assert.equal(pushTiming(undefined, { at: 'x', label: 'login', totalMs: 1 }), null);
  // 命令の種類に変な文字が来ても、そのまま保存しない
  assert.equal(pushTiming(null, { at: 'x', label: '<script>', totalMs: 1 }).save[0].what, undefined);
  // 壊れた前の記録（配列・文字）からでも積める
  assert.equal(pushTiming('broken', { at: 'x', label: 'tick', totalMs: 1 }).tick.length, 1);
  assert.equal(pushTiming({ tick: 'x' }, { at: 'x', label: 'tick', totalMs: 1 }).tick.length, 1);

  // 時間の測り方: 同じ名前は足し算・非同期も測る・例外でも数える
  let clock = 0;
  const watch = createStopwatch(() => clock);
  watch.time('zip', () => {
    clock += 3;
  });
  watch.time('zip', () => {
    clock += 4;
  });
  await watch.time('read', async () => {
    clock += 10;
  });
  assert.throws(() =>
    watch.time('run', () => {
      clock += 2;
      throw new Error('x');
    }),
  );
  assert.deepEqual(watch.result(), { totalMs: 19, zipMs: 7, readMs: 10, runMs: 2 });
}

// --- ② まとめと判定 ---------------------------------------------------------
{
  const limitMs = SERVER_TIME_LIMIT_SECONDS * 1000;
  const of = (ms) => ({ tick: ms.map((totalMs, i) => ({ at: `2026-12-0${i + 1}T00:00:00.000Z`, what: 'day', totalMs })), save: [] });
  assert.equal(timingVerdict(null), null, '記録が無いのに判定を出している');
  assert.equal(timingVerdict({ tick: [], save: [] }), null);
  const calm = summarizeTimings(of([200, 9000, 400]), 'tick');
  assert.equal(calm.count, 3);
  assert.equal(calm.maxMs, 9000);
  assert.equal(Math.round(calm.avgMs), 3200);
  assert.equal(calm.level, 'ok');
  assert.equal(timingVerdict(of([200, 9000])).level, 'ok');
  assert.equal(timingVerdict(of([200, limitMs * 0.35])).level, 'warn');
  const bad = timingVerdict(of([200, limitMs * 0.7]));
  assert.equal(bad.level, 'bad');
  assert.match(bad.title, /上限に近づいています/);
  assert.match(bad.title, /70%/);
  assert.match(bad.detail, /3回続くとリーグが止まります/);
  // 保存のほうが重くても判定に入る。保存は打ち切りを数えないので「止まる」とは言わない
  const slowSave = timingVerdict({ tick: of([100]).tick, save: [{ at: 'x', what: 'submit', totalMs: limitMs * 0.65 }] });
  assert.equal(slowSave.level, 'bad');
  assert.doesNotMatch(slowSave.detail, /リーグが止まります/);
  assert.match(slowSave.detail, /保存されません/);
  assert.equal(seconds(9000), '9.00秒');
  assert.equal(seconds(125400), '125秒');
}

// --- ③ 上限が vercel.json と同じ --------------------------------------------
{
  const vercel = JSON.parse(readFileSync(join(here, '../../vercel.json'), 'utf8'));
  assert.equal(
    vercel.functions['api/online.mjs'].maxDuration,
    SERVER_TIME_LIMIT_SECONDS,
    '画面の上限（SERVER_TIME_LIMIT_SECONDS）が vercel.json の maxDuration と違う',
  );
}

// --- ④ サービスの経路 -------------------------------------------------------
{
  let now = '2026-10-26T15:00:00.000Z';
  const store = createTestStore(`memory:timings-${process.pid}`);
  const service = new LeagueService(store, {
    members: [{ userId: 'admin', label: '管理者' }],
    adminId: 'admin',
    clock: () => now,
  });
  const admin = (await service.login('admin')).sessionId;
  const send = async (type, payload) => {
    const l = (await store.read()).league;
    return service.command('admin', admin, {
      requestId: `timings-${type}-${l?.revision ?? 0}`,
      revision: l?.revision ?? 0,
      type,
      payload,
    });
  };
  await send('create');
  const status = await service.tickStatus('admin', admin);
  assert.ok(status.timings, '点検の返事に処理時間が載っていない');
  assert.ok(
    status.timings.save.some((e) => e.what === 'create' && Number.isInteger(e.totalMs) && Number.isInteger(e.runMs)),
    '命令の保存が種類つきで残っていない',
  );
  // 定期処理は 'tick' で残る（手続きの締め切りを過ぎた形にして、自動決定させる）
  const l = (await store.read()).league;
  if (l.phase?.deadline) now = new Date(Date.parse(l.phase.deadline) + 60000).toISOString();
  else if (l.nextAdvanceAt) now = new Date(Date.parse(l.nextAdvanceAt) + 60000).toISOString();
  const ticked = await service.tick();
  assert.ok(ticked?.advanced, '検査の前提: 定期処理が締め切りの自動決定をしていない');
  const after = await service.tickStatus('admin', admin);
  assert.equal(after.timings.tick.length, 1, '定期処理の時間が tick に残っていない');
  assert.equal(after.timings.tick[0].what, 'phase');
  // 何もしなかった定期処理（進む時刻でない）は残さない
  await service.tick();
  assert.equal((await service.tickStatus('admin', admin)).timings.tick.length, 1, '何もしなかった定期処理を残している');
  // 読めなくても点検そのものは出す
  const broken = new LeagueService(
    Object.assign(Object.create(Object.getPrototypeOf(store)), store, {
      readTimings: async () => {
        throw new Error('読めない');
      },
    }),
    { members: [{ userId: 'admin', label: '管理者' }], adminId: 'admin', clock: () => now },
  );
  const quiet = console.error;
  console.error = () => {};
  try {
    const fallback = await broken.tickStatus('admin', admin);
    assert.equal(fallback.timings, null);
    assert.ok(fallback.health, '記録が読めないと点検ごと落ちる');
  } finally {
    console.error = quiet;
  }
}

// --- ⑤ 画面の部品が描ける ---------------------------------------------------
{
  const dir = await mkdtemp(join(tmpdir(), 'timings-'));
  try {
    const out = join(dir, 'bundle.mjs');
    await build({
      stdin: {
        contents: `
import React from 'react';
import { renderToString } from 'react-dom/server';
import { ServerTimings } from '../../src/online/ServerTimings.jsx';
export { React, renderToString, ServerTimings };
`,
        resolveDir: here,
        loader: 'jsx',
      },
      bundle: true,
      format: 'esm',
      platform: 'node',
      outfile: out,
      jsx: 'automatic',
      loader: { '.js': 'jsx', '.css': 'empty' },
      logLevel: 'error',
      // react-dom/server が node の組み込み（stream など）を require するので通す
      banner: {
        js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
      },
    });
    const { React, renderToString, ServerTimings } = await import(pathToFileURL(out).href);
    const empty = renderToString(React.createElement(ServerTimings, { timings: null }));
    assert.match(empty, /まだ記録がありません/);
    const html = renderToString(
      React.createElement(ServerTimings, {
        timings: {
          tick: [
            { at: '2026-12-04T00:00:00.000Z', what: 'day', totalMs: 210000, readMs: 3000, unzipMs: 900, runMs: 200000, viewsMs: 4000, writeMs: 3000, zipMs: 1200 },
          ],
          save: [{ at: '2026-12-04T01:00:00.000Z', what: 'lineup', totalMs: 300, runMs: 5 }],
        },
      }),
    );
    assert.match(html, /上限に近づいています/);
    assert.match(html, /1ターン進行/);
    assert.match(html, /スタメン・起用の保存/);
    assert.match(html, /直近の記録/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

console.log('online-timings-check PASS（記録の積み方・判定・上限・サービスの経路・画面の部品）');
