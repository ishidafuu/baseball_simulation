// 軽い読みで今季の試合の塊を読まない（監査23 判断2、いしだ「おすすめで」2026-12-05）の検査。
//   1年目のシーズンを半ばまで進めてから:
//   1. 保存の時に作った今季の試合の要約（`gamesDigest`。`server/seasonDigest.mjs`）だけで作ったビュー・
//      球団の索引が、試合をなめて作ったものと1文字も違わない
//   2. 編成の保存・名前の変更が、今季の試合の塊を読まない（軽い読みのまま、1回で済む）
//   3. 要約で答えられないとき（年の途中で移った人が変わった）は試合に触れる（保存側が塊まで読んでやり直す）
//   4. 要約の無い古い保存でも、塊まで読んでやり直して正しく保存でき、次からは塊を読まない
//   node tools/sim-harness/online-light-games-check.mjs
import { quietAsync, quiet } from './lib/quiet.mjs';
import assert from 'node:assert/strict';
import { createTestStore } from './lib/testStore.mjs';
import { LeagueService } from '../../server/leagueService.mjs';
import { projectLeague } from '../../server/projection.mjs';
import { buildTeamsIndex } from '../../server/archiveIndex.mjs';
import { splitBundle, assembleLight, SEASON_GAMES } from '../../server/storage/snapshotParts.mjs';
import { unpackRecords } from '../../server/storage/recordPacking.mjs';

const store = createTestStore('light-games-check');
const service = new LeagueService(store, { local: true, adminId: 'p1', members: [{ userId: 'p1' }] });
const session = (await service.login('p1')).sessionId;
let seq = 0;
const view = () => service.view('p1', session);
const send = async (type, payload) =>
  service.command('p1', session, { requestId: `light-games-${++seq}`, revision: (await view()).revision ?? 0, type, payload });

// 1年目のシーズンを半ばまで（今季の試合が数百）
await quietAsync(async () => {
  await send('create');
  await send('testmode', { on: true });
  for (let guard = 0; guard < 200; guard++) {
    const v = await view();
    const b = await store.read();
    const games = Object.keys(b.league.records?.seasons?.[b.league.season.year]?.games || {}).length;
    if (v.status === 'running' && games >= 300) break;
    if (v.status === 'running') await send('step', { turns: 24 });
    else await send('resolve');
  }
});
const bundle = await store.read();
const year = bundle.league.season.year;
const gameCount = Object.keys(bundle.league.records.seasons[year].games).length;
assert.equal(year, 1, '1年目のうちに試合が溜まらない');
assert.ok(gameCount >= 300, `今季の試合が溜まらない（${gameCount}）`);

// --- 1. 要約だけで作った答え == 試合から作った答え ---
const answers = (b) => {
  const out = {};
  for (const m of b.league.members) out[m.userId] = quiet(() => projectLeague(b, m.userId, null, null));
  out.teams = quiet(() => buildTeamsIndex(b));
  return JSON.stringify(out);
};
// 保存と同じく、分けて JSON にしてから戻す（要約は記録の部分に入る）
const stored = JSON.parse(JSON.stringify(splitBundle(bundle)));
// ⚠ 戻す関数は渡したものをその場で書き換えるので、読むたびに写しを渡す（本番は毎回読み直す）
const copy = (x) => JSON.parse(JSON.stringify(x));
const digest = unpackRecords(copy(stored.parts.records)).seasons[year].gamesDigest;
assert.ok(digest, '保存の時に今季の試合の要約を作っていない');
assert.equal(digest.ids.length, gameCount, '要約の試合の数が違う');
const refs = Object.fromEntries(Object.keys(stored.parts).map((name) => [name, {}]));
const lightRead = () => assembleLight(copy(stored.core), stored.order, { records: copy(stored.parts.records) }, refs);
const light = lightRead();
const expected = answers(bundle);
const actual = answers(light.bundle);
assert.equal(light.tracker.touched, null, `ビュー・球団の索引を作るのに今季の試合に触れた（${light.tracker.touched}）`);
assert.equal(actual, expected, '要約で作ったビュー・球団の索引が、試合から作ったものと違う');
// 何も変えずに保存の形を作ると、塊は前のまま・要約もそのまま
const prepared = light.inspect(light.bundle);
assert.ok(prepared, '試合を読まない軽い読みのまま保存できない');
assert.deepEqual(prepared.keepBlocksOf, [String(year)], '読まなかった年の塊を前のまま使う印が無い');
assert.deepEqual(prepared.gameBlocks, {}, '読まなかった試合の塊を書こうとした');
const again = unpackRecords(prepared.records).seasons[year];
assert.equal(again.games, SEASON_GAMES, '読まなかった試合の場所が印に戻らない');
assert.deepEqual(again.gamesDigest, digest, '要約が保存し直しで変わった');

// --- 3. 年の途中で移った人が変わったら、要約の球団ごとの成績は使わない（試合に触れる） ---
{
  const stale = lightRead();
  const season = stale.bundle.league.records.seasons[year];
  const someone = Object.values(season.players).find((rec) => (rec.teams?.length || 0) === 1);
  assert.ok(someone, '前提: 移っていない人が居ない');
  someone.teams = [...someone.teams, '移った先'];
  assert.throws(() => answers(stale.bundle), /今季の試合/);
  assert.ok(String(stale.tracker.touched).startsWith('今季の試合'), '移った人が変わったのに要約の球団ごとの成績を使った');
}

// --- 2. 編成の保存・名前の変更は、今季の試合の塊を読まない ---
const lightOnly = async (label, fn) => {
  await fn();
  assert.equal(store.lastMode, 'light', `${label}で今季の試合の塊まで読んだ（${store.lastMode}）`);
  assert.equal(store.lastAttempts, 1, `${label}で読み直した`);
};
const v = await view();
assert.equal(v.status, 'running');
const lineup = v.lineup;
await lightOnly('編成の保存', () =>
  send('lineup', {
    ...lineup,
    battingOrder: lineup.battingOrder.map((e, i, all) => ({ ...e, battingOrder: all.length - i })),
    baseLineup: lineup,
  }),
);
await lightOnly('名前の変更', () => send('profile', { teamName: v.teamName, playerName: 'P1' }));
// 読まなかった塊は保存から消えない（全体を読むと試合が全部戻る）
assert.equal(
  Object.keys((await store.read()).league.records.seasons[year].games).length,
  gameCount,
  '試合を読まずに保存したら今季の試合が戻らない',
);

// --- 4. 要約の無い古い保存: 塊まで読んでやり直し、保存し直したあとは読まない ---
{
  const raw = store.rawForTest();
  const records = JSON.parse(raw.parts.records);
  const packed = unpackRecords(records);
  assert.ok(packed.seasons[year].gamesDigest, '前提: 要約がある');
  // 要約を外した記録の部分に差し替える（この PR より前の保存と同じ形）
  const stripped = JSON.parse(JSON.stringify(records), (key, value) =>
    value && typeof value === 'object' && !Array.isArray(value) && value.gamesDigest ? (({ gamesDigest, ...rest }) => rest)(value) : value,
  );
  raw.parts.records = JSON.stringify(stripped);
  assert.equal(unpackRecords(JSON.parse(raw.parts.records)).seasons[year].gamesDigest, undefined);
  await send('profile', { teamName: v.teamName, playerName: 'P1b' });
  assert.equal(store.lastMode, 'light-games', '要約の無い保存で、塊まで読んでやり直さない');
  assert.equal(store.lastAttempts, 2);
  await lightOnly('要約を作り直した後の名前の変更', () => send('profile', { teamName: v.teamName, playerName: 'P1c' }));
}

console.log(`online-light-games-check PASS（今季の試合 ${gameCount}・要約で作った答えが同じ・編成の保存で塊を読まない）`);
