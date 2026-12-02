// 自動進行の点検（リーグ管理）の検査。
//
// ⚠ 2026-11-30 開幕の夜、cron が存在しない関数を叩き続けて 404 になり、8時間だれも気づかなかった
//    （画面は「開幕待ち・進行中」のまま）。届いた時刻を残し（`noteTick`）、管理画面で
//    「届いていない」「届いているのに予定を過ぎた」を出す（`src/online/tickHealth.js`）。
//    ここでは ① 判定の表 ② 定期処理が届いたら時刻が残る ③ 管理者だけ ④ 本番の保存先の書き方
//    （1列だけ PATCH・列が無い環境で定期処理を落とさない）を見る。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tickHealth, TICK_SILENT_MINUTES, TICK_EVERY_MINUTES, SQL_REGISTER, SQL_SETUP } from '../../src/online/tickHealth.js';
import { createTestStore } from './lib/testStore.mjs';
import { LeagueService } from '../../server/leagueService.mjs';
import { routeSignedIn } from '../../server/http.mjs';
import { SupabaseStore } from '../../server/storage/supabaseStore.mjs';

const at = (base, minutes) => new Date(Date.parse(base) + minutes * 60000).toISOString();
const NOW = '2026-11-30T00:00:00.000Z';

// --- ① 判定の表 ---------------------------------------------------------
{
  const running = { now: NOW, status: 'running', nextAdvanceAt: at(NOW, 30) };
  assert.equal(tickHealth({ ...running, lastTickAt: at(NOW, -3) }).key, 'ok');
  // 開幕の夜の形: 一度も届いていない・ずっと前に届いたきり
  assert.equal(tickHealth({ ...running, lastTickAt: null }).key, 'silent');
  assert.equal(tickHealth({ ...running, lastTickAt: at(NOW, -(TICK_SILENT_MINUTES + 1)) }).key, 'silent');
  // 1回の取りこぼし（10分前）では騒がない
  assert.equal(tickHealth({ ...running, lastTickAt: at(NOW, -10) }).key, 'ok');
  // 届いているのに予定を20分過ぎた
  assert.equal(
    tickHealth({ now: NOW, status: 'running', nextAdvanceAt: at(NOW, -20), lastTickAt: at(NOW, -2) }).key,
    'overdue',
  );
  // 手続き中は締め切りで見る
  assert.equal(
    tickHealth({ now: NOW, status: 'waiting', phaseDeadline: at(NOW, -20), lastTickAt: at(NOW, -2) }).key,
    'overdue',
  );
  assert.equal(
    tickHealth({ now: NOW, status: 'waiting', phaseDeadline: at(NOW, 600), lastTickAt: at(NOW, -2) }).key,
    'ok',
  );
  // 止めた・エラーは呼び出しより先に言う
  assert.equal(tickHealth({ now: NOW, status: 'paused', lastTickAt: null }).key, 'paused');
  const failed = tickHealth({ now: NOW, status: 'error', error: '日次処理に失敗しました。', lastTickAt: null });
  assert.equal(failed.key, 'error');
  assert.match(failed.detail, /日次処理に失敗しました/);
  // 列がまだ無い・ローカル
  assert.equal(tickHealth({ ...running, unsupported: true }).key, 'setup');
  assert.equal(tickHealth({ ...running, local: true, lastTickAt: null }).key, 'local');
}

// --- ②③ サービス: 届いたら時刻が残る・管理者だけ --------------------------
{
  let now = '2026-10-26T15:00:00.000Z';
  const store = createTestStore(`memory:tick-health-${process.pid}`);
  const service = new LeagueService(store, {
    members: [{ userId: 'admin', label: '管理者' }],
    adminId: 'admin',
    clock: () => now,
  });
  const admin = (await service.login('admin')).sessionId;
  const guest = (await service.login('guest')).sessionId;
  const send = async (userId, sessionId, type, payload) => {
    const l = (await store.read()).league;
    return service.command(userId, sessionId, {
      requestId: `tick-${type}-${l?.revision ?? 0}`,
      revision: l?.revision ?? 0,
      type,
      payload,
    });
  };
  await send('admin', admin, 'create');
  await send('guest', guest, 'join', { teamName: 'テスト球団' });
  const route = (userId, sessionId) =>
    routeSignedIn(service, {
      action: 'tickStatus',
      method: 'GET',
      url: new URL('http://x/api/online?action=tickStatus'),
      body: null,
      userId,
      sessionId,
    });
  const before = await route('admin', admin);
  assert.equal(before.lastTickAt, null, '定期処理の前から届いたことになっている');
  assert.equal(before.health.key, 'silent', '一度も届いていないのに「正常」');
  // 定期処理が届く（進む時刻でなくても残す）
  now = at(now, 1);
  await service.tick();
  const after = await route('admin', admin);
  assert.equal(after.lastTickAt, now, '届いた時刻が残っていない');
  assert.notEqual(after.health.key, 'silent');
  // 参加者は見られない
  await assert.rejects(() => route('guest', guest), (e) => e.status === 403, '参加者が点検を見られた');
}

// --- ④ 本番の保存先: 1列だけ PATCH・列が無くても定期処理を落とさない ----------
{
  const calls = [];
  let missing = false;
  const fetchImpl = async (url, init) => {
    calls.push({ url, method: init.method || 'GET', body: init.body });
    if (missing) return new Response(JSON.stringify({ code: '42703' }), { status: 400 });
    if ((init.method || 'GET') === 'PATCH') return new Response(null, { status: 204 });
    return new Response(JSON.stringify([{ last_tick_at: '2026-11-30T00:05:00+00:00' }]), { status: 200 });
  };
  const store = new SupabaseStore({ url: 'https://example.supabase.co', serviceKey: 'key', fetchImpl });
  await store.noteTick('2026-11-30T00:05:00.000Z');
  assert.equal(calls[0].method, 'PATCH');
  assert.match(calls[0].url, /online_control\?id=eq\.pennant$/);
  assert.deepEqual(JSON.parse(calls[0].body), { last_tick_at: '2026-11-30T00:05:00.000Z' }, '管理行の1列だけを書いていない');
  assert.deepEqual(await store.readTickStatus(), { lastTickAt: '2026-11-30T00:05:00.000Z' });
  // 列がまだ無い環境（SQL を流す前）
  missing = true;
  calls.length = 0;
  await store.noteTick('2026-11-30T00:10:00.000Z'); // 例外にしない
  await store.noteTick('2026-11-30T00:15:00.000Z'); // 2回目からは書きに行かない
  assert.equal(calls.length, 1, '列が無いのに毎回書きに行っている');
  assert.deepEqual(await store.readTickStatus(), { lastTickAt: null, unsupported: true });
  assert.ok(!store.narrowSelectUnsupported, '列が無いだけで、ほかの読み出しを全列に落としている');
}

// --- ⑤ 画面に出す SQL が supabase/ の SQL と同じ ----------------------------
// ⚠ 片方だけ直すと、止まったときの手順が本番と違うジョブを入れ直させてしまう
{
  const squash = (text) => text.replace(/\s+/g, ' ').trim();
  const cron = readFileSync(new URL('../../supabase/cron.example.sql', import.meta.url), 'utf8');
  const body = (text) => squash(text.slice(text.indexOf('$command$'), text.lastIndexOf('$command$')));
  assert.equal(body(SQL_REGISTER), body(cron), '画面の「ジョブの入れ直し」が cron.example.sql の中身と違う');
  const job = cron.match(/\('online-turn', '([^']+)'\)/);
  assert.ok(job, 'cron.example.sql に online-turn のジョブが無い');
  assert.ok(SQL_REGISTER.includes(`'online-turn', '${job[1]}'`), '画面の「ジョブの入れ直し」の刻みが cron.example.sql と違う');
  assert.equal(job[1], `*/${TICK_EVERY_MINUTES} * * * *`, 'cron の刻みと TICK_EVERY_MINUTES が違う');
  const migration = squash(
    readFileSync(new URL('../../supabase/migrations/202611300001_online_tick_seen.sql', import.meta.url), 'utf8')
      .replace(/--.*$/gm, ''),
  );
  assert.equal(squash(SQL_SETUP), migration, '画面の「点検の準備」が 202611300001_online_tick_seen.sql と違う');
}

console.log('■ 自動進行の点検: OK（判定の表 / 届いたら時刻が残る / 管理者だけ / 本番は1列だけ書き、列が無くても定期処理を落とさない / 画面の SQL が supabase/ と同じ）');
