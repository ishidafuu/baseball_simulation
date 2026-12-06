// 画面のエラー（リーグ管理の「画面のエラー」）の検査。
//
// ⚠ 監査 2026-12-04 B5: 参加者の画面でエラーが出ても、こちらには何も届かなかった。
//    ブラウザ（`src/online/errorReport.js`）・アプリが `?action=clientError` で送り、
//    サーバー（`server/clientErrors.mjs`）が管理行の1列に残し、管理画面（`ClientErrors.jsx`）が出す。
//    ここでは ① 形を整える（長さ・URL の合言葉を落とす） ② 送りすぎ・ためすぎの上限
//    ③ サービス: だれでも送れて管理者だけ見る・消す ④ 本番の保存先（1列だけ・列が無くても落ちない）
//    ⑤ ブラウザの送る係（同じものは1回・1回の表示の上限・ログイン待ち） ⑥ 画面の SQL と移行の SQL の照合 を見る。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  cleanReport,
  addClientError,
  projectClientErrors,
  CLIENT_ERROR_LIMIT,
  CLIENT_ERROR_PER_HOUR,
} from '../../server/clientErrors.mjs';
import { createErrorReporter, MAX_PER_PAGE, describeThrown } from '../../src/online/errorReport.js';
import { createTestStore } from './lib/testStore.mjs';
import { LeagueService } from '../../server/leagueService.mjs';
import { routeSignedIn } from '../../server/http.mjs';
import { SupabaseStore } from '../../server/storage/supabaseStore.mjs';

const at = (base, minutes) => new Date(Date.parse(base) + minutes * 60000).toISOString();
const NOW = '2026-12-04T00:00:00.000Z';

// --- ① 形を整える ---------------------------------------------------------
{
  assert.equal(cleanReport(null), null);
  assert.equal(cleanReport({ message: '   ' }), null, '中身の無い報告を残している');
  const report = cleanReport({
    client: 'evil',
    kind: 'whatever',
    message: 'x'.repeat(1000),
    source: 'https://example.com/online?invite=SECRET#token=abc:10:5',
    stack: 'at f (https://example.com/assets/a.js?invite=SECRET:1:2)\n'.repeat(100),
    page: '/online',
  });
  assert.equal(report.client, 'web');
  assert.equal(report.kind, 'error');
  assert.ok(report.message.length <= 300, '文の長さを切っていない');
  assert.ok(report.stack.length <= 1500, '呼び出し履歴の長さを切っていない');
  assert.doesNotMatch(report.source + report.stack, /SECRET|token=/, 'URL の合言葉を残している');
  assert.match(report.stack, /assets\/a\.js/, 'URL そのものまで消している');
  assert.equal(cleanReport({ client: 'app', kind: 'crash', message: 'NPE' }).client, 'app');
  // 相対の URL・文の中の鍵も隠す
  const relative = cleanReport({ message: 'GET /api/online?action=inviteCheck&invite=SECRET failed; token=ABC' });
  assert.doesNotMatch(relative.message, /SECRET|ABC/, '相対の URL の合言葉を残している');
  assert.match(relative.message, /action=inviteCheck/, '鍵でない問い合わせまで消している');
  // 配布 HTML に埋め込んだ JS の場所はページの URL になる: 合言葉は消し、行・列は残す（監査23）
  const inline = cleanReport({ message: 'x', stack: 'at f (https://x.app/online?invite=SECRET:1:4567)\nat g (https://x.app/online#a:2:9)' });
  assert.doesNotMatch(inline.stack, /SECRET/, '埋め込みの JS の場所に合言葉を残している');
  assert.match(inline.stack, /x\.app\/online:1:4567\)/, '呼び出し履歴の行・列まで消している');
  assert.match(inline.stack, /x\.app\/online:2:9\)/, '断片の後の行・列まで消している');
  // JSON の形・Bearer の鍵も隠す
  const json = cleanReport({ message: 'JSON input: {"access_token":"AAA","refresh_token":"BBB","name":"ok"} Bearer eyJ.abc-def' });
  assert.doesNotMatch(json.message, /AAA|BBB|eyJ/, 'JSON・Bearer の鍵を残している');
  assert.match(json.message, /"name":"ok"/, '鍵でない項目まで消している');
  // アプリとサーバーの書き方（accessToken）・文に入れ直した JSON
  const camel = cleanReport({ message: 'Unexpected JSON: {"accessToken":"AAA","refreshToken":"BBB"} / {\\"token\\":\\"CCC\\",\\"x\\":\\"ok\\"}' });
  assert.doesNotMatch(camel.message, /AAA|BBB|CCC/, 'アプリの書き方の鍵を残している');
  assert.match(camel.message, /x\\":\\"ok/, '鍵でない項目まで消している');
  // 送る側が300字で切った（閉じ引用符の無い）値・名前の無い JWT・camelCase の key=・id_token も隠す。
  // JSON の "code"（Supabase のエラーコード）は残す（監査24）
  const cut = cleanReport({ message: 'JSON input: .....{"access_token":"eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIx' });
  assert.doesNotMatch(cut.message, /hbGci|zdWIi/, '途中で切れた JSON の鍵を残している');
  const cutEscaped = cleanReport({ message: '{\\"refresh_token\\":\\"abcdefSECRET\\' });
  assert.doesNotMatch(cutEscaped.message, /SECRET/, '文に入れ直した JSON の、閉じの \\ で切れた鍵を残している');
  const loose = cleanReport({ message: "accessToken=ZZZ {token: 'eyJhbGciOiJI.eyJzdWIi.sig'} \"id_token\":\"QQQ\"" });
  assert.doesNotMatch(loose.message, /ZZZ|hbGci|QQQ/, '名前の無い JWT・camelCase・id_token の鍵を残している');
  const pg = cleanReport({ message: '{"code":"23505","message":"duplicate key"}' });
  assert.match(pg.message, /"code":"23505"/, 'Supabase のエラーコードまで隠している');
}

// --- ② 送りすぎ・ためすぎ ---------------------------------------------------
{
  const report = cleanReport({ message: 'TypeError: a is undefined', source: 'x.js:1:1' });
  let state = null;
  // 同じエラーは1件にまとめて回数を足す。別の人でも同じ件
  ({ state } = addClientError(state, report, { userId: 'u1', now: NOW }));
  ({ state } = addClientError(state, report, { userId: 'u2', now: at(NOW, 1) }));
  assert.equal(state.items.length, 1, '同じエラーをまとめていない');
  assert.equal(state.items[0].count, 2);
  assert.equal(state.total, 2);
  assert.deepEqual(state.items[0].users, ['u1', 'u2']);
  assert.equal(state.items[0].firstAt, NOW);
  // 種類は上限まで。新しいものが先頭で、古いものから捨てる
  for (let i = 0; i < CLIENT_ERROR_LIMIT + 5; i++)
    ({ state } = addClientError(state, cleanReport({ message: `e${i}` }), { userId: `x${i}`, now: at(NOW, 2) }));
  assert.equal(state.items.length, CLIENT_ERROR_LIMIT, '種類の上限を越えて残している');
  assert.equal(state.items[0].message, `e${CLIENT_ERROR_LIMIT + 4}`);
  assert.ok(!state.items.some((item) => item.message === 'TypeError: a is undefined'), '古いものを捨てていない');
  // 1人1時間の上限
  let flood = null;
  let kept = 0;
  for (let i = 0; i < CLIENT_ERROR_PER_HOUR + 10; i++) {
    const result = addClientError(flood, cleanReport({ message: `f${i}` }), { userId: 'loop', now: at(NOW, i) });
    if (result.accepted) kept++;
    flood = result.state;
  }
  assert.equal(kept, CLIENT_ERROR_PER_HOUR, '1人の上限を越えて受けている');
  // 1時間たてばまた受ける
  assert.ok(addClientError(flood, cleanReport({ message: 'later' }), { userId: 'loop', now: at(NOW, 61) }).accepted);
  // 別の人は止めない
  assert.ok(addClientError(flood, cleanReport({ message: 'other' }), { userId: 'other', now: at(NOW, 40) }).accepted);
  // 保存の大きさ（上限まで長い報告で埋めても）
  let big = null;
  for (let i = 0; i < CLIENT_ERROR_LIMIT; i++)
    ({ state: big } = addClientError(
      big,
      cleanReport({ message: `${i}${'m'.repeat(400)}`, source: 's'.repeat(400), stack: 'k'.repeat(4000), page: 'p'.repeat(400), agent: 'a'.repeat(400) }),
      { userId: `u${i}`, now: NOW },
    ));
  const bytes = Buffer.byteLength(JSON.stringify(big));
  assert.ok(bytes < 90000, `保存が大きすぎる（${bytes}バイト）`);
  // 管理画面に出す形: 球団名で出す・1人あたりの回数は出さない
  const shown = projectClientErrors(state, [{ userId: `x${CLIENT_ERROR_LIMIT + 4}`, teamName: '北の球団' }]);
  assert.deepEqual(shown.items[0].teams, ['北の球団']);
  assert.equal(shown.items[1].teams[0], '参加者');
  assert.ok(!('rate' in shown) && !('users' in shown.items[0]), '管理画面に内部の印を出している');
}

// --- ③ サービス: だれでも送れて、管理者だけ見る・消す --------------------------
{
  const store = createTestStore(`memory:client-error-${process.pid}`);
  const service = new LeagueService(store, {
    members: [{ userId: 'admin', label: '管理者' }],
    adminId: 'admin',
    clock: () => NOW,
  });
  const admin = (await service.login('admin')).sessionId;
  const guest = (await service.login('guest')).sessionId;
  const l0 = (await store.read()).league;
  await service.command('admin', admin, { requestId: 'client-error-create', revision: l0?.revision ?? 0, type: 'create' });
  const l1 = (await store.read()).league;
  await service.command('guest', guest, { requestId: 'client-error-join', revision: l1.revision, type: 'join', payload: { teamName: 'テスト球団' } });
  const revision = (await store.read()).league.revision;
  const route = (action, method, userId, sessionId, body = null) =>
    routeSignedIn(service, {
      action,
      method,
      url: new URL(`http://x/api/online?action=${action}`),
      body,
      userId,
      sessionId,
    });
  const sent = await route('clientError', 'POST', 'guest', guest, { message: 'ReferenceError: x is not defined', source: 'a.js:1:1', page: '/online' });
  assert.deepEqual(sent, { ok: true, kept: true });
  // 中身の無い報告はエラーにしない（送った側で繰り返させない）
  assert.deepEqual(await route('clientError', 'POST', 'guest', guest, { nope: 1 }), { ok: true, kept: false });
  assert.equal((await store.read()).league.revision, revision, 'エラーの報告でリーグの版が上がった');
  const list = await route('clientErrors', 'GET', 'admin', admin);
  assert.equal(list.total, 1);
  assert.equal(list.items[0].message, 'ReferenceError: x is not defined');
  const guestTeam = (await store.read()).league.members.find((m) => m.userId === 'guest').teamName;
  assert.ok(guestTeam);
  assert.deepEqual(list.items[0].teams, [guestTeam], 'だれの画面か球団名で出ていない');
  await assert.rejects(() => route('clientErrors', 'GET', 'guest', guest), (e) => e.status === 403, '参加者がエラーの一覧を見られた');
  await assert.rejects(() => route('clientErrors', 'POST', 'guest', guest, { clear: true }), (e) => e.status === 403, '参加者がエラーを消せた');
  const cleared = await route('clientErrors', 'POST', 'admin', admin, { clear: true });
  assert.equal(cleared.total, 0);
  assert.equal((await route('clientErrors', 'GET', 'admin', admin)).items.length, 0, '消したのに残っている');
}

// --- ④ 本番の保存先: 1列だけ・列が無くても落ちない ----------------------------
{
  const calls = [];
  let missing = false;
  let column = null;
  const fetchImpl = async (url, init) => {
    calls.push({ url, method: init.method || 'GET', body: init.body });
    if (missing) return new Response(JSON.stringify({ code: '42703' }), { status: 400 });
    if ((init.method || 'GET') === 'PATCH') {
      column = JSON.parse(init.body).client_errors;
      return new Response(null, { status: 204 });
    }
    return new Response(JSON.stringify([{ client_errors: column }]), { status: 200 });
  };
  const store = new SupabaseStore({ url: 'https://example.supabase.co', serviceKey: 'key', fetchImpl });
  assert.deepEqual(await store.readClientErrors(), { stored: null });
  // 参加者かどうかは芯で見る（ここでは芯の読みだけ差し替える）
  const withCore = (s) =>
    Object.assign(Object.create(s), {
      readLight: async () => ({ bundle: { league: { members: [{ userId: 'u1', teamName: 'A' }] } } }),
    });
  const service = new LeagueService(withCore(store), { members: [], adminId: 'admin', clock: () => NOW });
  assert.deepEqual(await service.reportClientError('u1', { message: 'boom' }), { ok: true, kept: true });
  const patch = calls.find((c) => c.method === 'PATCH');
  assert.match(patch.url, /online_control\?id=eq\.pennant$/);
  assert.deepEqual(Object.keys(JSON.parse(patch.body)), ['client_errors'], '管理行の1列だけを書いていない');
  assert.ok(calls.every((c) => !/online_publish|online_snapshot/.test(c.url)), 'エラーの報告でリーグの保存を読み書きしている');
  // 列がまだ無い環境（SQL を流す前）
  const fresh = new SupabaseStore({ url: 'https://example.supabase.co', serviceKey: 'key', fetchImpl });
  missing = true;
  calls.length = 0;
  const freshCore = withCore(fresh);
  const service2 = new LeagueService(freshCore, { members: [], adminId: 'admin', clock: () => NOW });
  assert.deepEqual(await service2.reportClientError('u1', { message: 'boom' }), { ok: true, kept: false });
  assert.deepEqual(await service2.reportClientError('u1', { message: 'boom2' }), { ok: true, kept: false });
  assert.equal(calls.length, 1, '列が無いのに毎回読みに行っている');
  assert.ok(!freshCore.narrowSelectUnsupported, '列が無いだけで、ほかの読み出しを全列に落としている');
  // 管理者が SQL を流した後: 管理者の画面（force）は読みに行き、直っていれば参加者の報告もまた受ける
  missing = false;
  assert.deepEqual(await freshCore.readClientErrors({ force: true }), { stored: column });
  assert.deepEqual(await service2.reportClientError('u1', { message: 'boom3' }), { ok: true, kept: true }, 'SQL を流した後も受けていない');
  // 参加者でない人（抜けた人など）の報告は捨てる
  assert.deepEqual(await service2.reportClientError('stranger', { message: 'spam' }), { ok: true, kept: false }, '参加者でない人の報告を残した');
}

// --- ⑤ ブラウザの送る係 ------------------------------------------------------
{
  const posted = [];
  let auth = null;
  const reporter = createErrorReporter({
    post: async (a, report) => {
      posted.push({ a, report });
      return true;
    },
    getAuth: () => auth,
    page: () => '/online',
  });
  // ログイン前はためるだけ
  assert.ok(reporter.capture({ kind: 'error', message: 'before login', source: 'a.js:1:1' }));
  await reporter.flush();
  assert.equal(posted.length, 0, 'ログイン前に送っている');
  auth = { accessToken: 't', userId: 'u', sessionId: 's', expiresAt: Date.now() + 60000 };
  await reporter.flush();
  assert.equal(posted.length, 1, 'ログインした後にためたものを送っていない');
  assert.equal(posted[0].report.page, '/online');
  // 同じエラーは1回だけ
  assert.ok(!reporter.capture({ kind: 'error', message: 'before login', source: 'a.js:1:1' }), '同じエラーを2回送っている');
  // 送っても役に立たないもの
  assert.ok(!reporter.capture({ kind: 'error', message: 'ResizeObserver loop completed with undelivered notifications.' }));
  assert.ok(!reporter.capture({ kind: 'error', message: 'x', source: 'chrome-extension://abc/content.js:1:1' }));
  assert.ok(!reporter.capture({ kind: 'error', message: 'Script error.' }));
  assert.ok(!reporter.capture({ kind: 'promise', message: 'AbortError: The operation was aborted.' }));
  // 1回の表示の上限
  for (let i = 0; i < MAX_PER_PAGE * 3; i++) reporter.capture({ kind: 'error', message: `loop ${i}` });
  await reporter.flush();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await reporter.flush();
  assert.equal(posted.length, MAX_PER_PAGE, '1回の表示で上限を越えて送っている');
  // 送るのに失敗しても投げない
  const failing = createErrorReporter({
    post: async () => {
      throw new Error('offline');
    },
    getAuth: () => auth,
  });
  failing.capture({ message: 'x' });
  await failing.flush();
  // 鍵を読むところで投げても、送る係の失敗が unhandledrejection にならない（監査23）
  let unhandled = 0;
  const onUnhandled = () => unhandled++;
  process.on('unhandledRejection', onUnhandled);
  const noStorage = createErrorReporter({
    post: async () => true,
    getAuth: () => {
      throw new Error('SecurityError: localStorage');
    },
  });
  noStorage.capture({ message: 'y' });
  await new Promise((resolve) => setTimeout(resolve, 10));
  process.off('unhandledRejection', onUnhandled);
  assert.equal(unhandled, 0, '送る係の失敗を受けていない（毎分 unhandledrejection が出る）');
  // 投げられたものの読み方
  assert.equal(describeThrown(new TypeError('bad')).message, 'TypeError: bad');
  assert.equal(describeThrown('plain').message, 'plain');
  assert.equal(describeThrown(undefined).message, '');
}

// --- ⑥ 画面の SQL と移行の SQL ------------------------------------------------
{
  const jsx = readFileSync(new URL('../../src/online/ClientErrors.jsx', import.meta.url), 'utf8');
  const shown = jsx.match(/SQL_CLIENT_ERRORS_SETUP = `([\s\S]*?)`;/)?.[1];
  assert.ok(shown, '画面の準備の SQL が見つからない');
  const migration = readFileSync(
    new URL('../../supabase/migrations/202612040001_online_client_errors.sql', import.meta.url),
    'utf8',
  )
    .split('\n')
    .filter((line) => line.trim() && !line.trim().startsWith('--'))
    .join('\n');
  assert.equal(shown.trim(), migration.trim(), '画面の準備の SQL が移行の SQL と違う');
}

console.log('online-client-error-check: ok');
