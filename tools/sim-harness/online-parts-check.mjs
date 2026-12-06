// 保存一式を「芯」と「部分」に分けて持つ形（server/storage/snapshotParts.mjs）の検査。
//   - 分けて戻すと1文字も違わない（キーの順も含む）
//   - 編成・名前・ログインは軽い読み（世界を読まない）のまま済む
//   - 世界に触れたら全体でやり直す。例外を握りつぶされても、複製（structuredClone）でも取りこぼさない
//   - 本番の保存（SupabaseStore）: 古い形を読める／軽い読みでは世界を取りに行かない／
//     変わらない部分は上げ直さない／3世代より古い部分は消す
import assert from 'node:assert/strict';
import { gzipSync, gunzipSync } from 'node:zlib';
import { createTestStore } from './lib/testStore.mjs';
import { LeagueService } from '../../server/leagueService.mjs';
import { SupabaseStore } from '../../server/storage/supabaseStore.mjs';
import { sessionIdsOf } from '../../server/sessions.mjs';
import {
  splitBundle,
  assembleBundle,
  assembleLight,
  NeedsFullWorld,
  SNAPSHOT_FORMAT,
  PAST_GAMES,
  SAME_AS_SCHEDULE,
  isSplitSnapshot,
  isGameBlockName,
} from '../../server/storage/snapshotParts.mjs';
import {
  packRecords,
  unpackRecords,
  packPastGames,
  unpackPastGames,
  isPackedPart,
} from '../../server/storage/recordPacking.mjs';

/**
 * 軽い読みで読む部分（本番の `loadSnapshot`・`MemoryStore` と同じく、記録と今季の試合の塊）の写し
 */
const lightParts = (parts) => {
  const out = {};
  for (const [name, part] of Object.entries(parts))
    if (name === 'records' || isGameBlockName(name)) out[name] = JSON.parse(JSON.stringify(part));
  return out;
};
const store = createTestStore('parts-check');
let now = '2026-10-28T00:00:00.000Z';
const service = new LeagueService(store, {
  local: true,
  adminId: 'a',
  members: [{ userId: 'a' }, { userId: 'b' }],
  clock: () => now,
});
const sessions = { a: (await service.login('a')).sessionId, b: (await service.login('b')).sessionId };
let seq = 0;
const send = async (user, type, payload) =>
  service.command(user, sessions[user], {
    requestId: `parts-check:${++seq}`,
    revision: (await service.view(user, sessions[user])).revision ?? 0,
    type,
    payload,
  });
await send('a', 'create');
assert.equal(store.lastMode, 'full', 'リーグの作成は全体で読む');
sessions.a = (await service.login('a')).sessionId;
assert.equal(store.lastMode, 'light', 'ログインは世界を読まない');

// --- 分けて戻すと元どおり（キーの順も含めて JSON が一致）
{
  const bundle = await store.read();
  const text = JSON.stringify(bundle);
  const { core, order, parts } = splitBundle(bundle);
  assert.equal(JSON.stringify(bundle), text, '分けても元の一式を変えない');
  assert.ok(parts.world, '世界を部分に出す');
  const names = bundle.league.season.settings.teamNames;
  assert.deepEqual(Object.keys(core.league.game.teams).sort(), [...names].sort(), '芯にはリーグの球団だけ');
  assert.ok(Object.keys(parts.world.teams).length > 100, 'リーグ外の球団は世界の部分へ');
  assert.equal(core.league.game.pools, undefined);
  const back = assembleBundle(JSON.parse(JSON.stringify(core)), order, JSON.parse(JSON.stringify(parts)));
  assert.equal(JSON.stringify(back), text, '戻すと1文字も違わない（球団の並びも同じ）');
  assert.ok(JSON.stringify(core).length * 3 < text.length, `芯が十分小さい（${JSON.stringify(core).length} / ${text.length}）`);
}

// --- 今季の試合結果の二重持ち（`season.results[].result` と `schedule[].result`）は芯に1回だけ書く
//     （監査 2026-11-20。1年目8月の芯で約1.8MB）。戻すと1文字も違わず、試合直後と同じく同じものを指す
{
  const bundle = await store.read();
  const season = bundle.league.season;
  const games = season.schedule.slice(0, 3);
  const shared = { homeScore: 3, awayScore: 1, decisions: { winningPitcher: { id: 1, name: '勝' } }, pitcherChanges: [] };
  games[0].result = shared;
  games[1].result = { homeScore: 2, awayScore: 2, decisions: {}, pitcherChanges: [] };
  // 0: 同じオブジェクト / 1: 中身が同じ別のオブジェクト / 2: 中身が違う（印にしない）
  games[2].result = { homeScore: 5, awayScore: 0, decisions: {}, pitcherChanges: [] };
  season.results = [
    { gameId: games[0].id, date: games[0].date, home: games[0].home, away: games[0].away, result: shared },
    { gameId: games[1].id, date: games[1].date, home: games[1].home, away: games[1].away, result: JSON.parse(JSON.stringify(games[1].result)) },
    { gameId: games[2].id, date: games[2].date, home: games[2].home, away: games[2].away, result: { ...games[2].result, homeScore: 6 } },
  ];
  const text = JSON.stringify(bundle);
  const { core, order, parts } = splitBundle(bundle);
  assert.equal(JSON.stringify(bundle), text, '分けても元の一式を変えない（二重持ちの印は写しに付ける）');
  assert.deepEqual(
    core.league.season.results.map((r) => r.result === SAME_AS_SCHEDULE),
    [true, true, false],
    '同じ中身の結果だけを印にする',
  );
  const back = assembleBundle(JSON.parse(JSON.stringify(core)), order, JSON.parse(JSON.stringify(parts)));
  assert.equal(JSON.stringify(back), text, '二重持ちを戻すと1文字も違わない');
  const byId = new Map(back.league.season.schedule.map((g) => [g.id, g]));
  assert.equal(back.league.season.results[0].result, byId.get(games[0].id).result, '戻した結果は日程の結果と同じものを指す');
  // 軽い読みでも戻り、そのまま保存すると印に戻る
  const refs = Object.fromEntries(Object.keys(parts).map((n) => [n, {}]));
  const run = assembleLight(
    JSON.parse(JSON.stringify(core)),
    order,
    lightParts(parts),
    refs,
  );
  assert.deepEqual(run.bundle.league.season.results[1].result, games[1].result, '軽い読みでも二重持ちを戻す');
  const saved = run.inspect(run.bundle);
  assert.equal(saved.core.league.season.results[0].result, SAME_AS_SCHEDULE, '軽い読みのまま保存しても1回だけ書く');
  assert.equal(JSON.stringify(run.bundle.league.season.results[2].result), JSON.stringify(season.results[2].result));
}

// --- 終わった年の試合の記録は別の部分（F1。1年で約22MB増え、軽い読みでも毎回読んでいた）
{
  const bundle = await store.read();
  const year = bundle.league.season.year;
  // 終わった年を2つ作る（記録の形だけ。試合1つずつ）
  const past = (y) => ({ year: y, players: {}, games: { 1: { gameId: 1, teams: {} } }, complete: true });
  bundle.league.records ||= { version: 1, seasons: {} };
  bundle.league.records.seasons = { [year - 2]: past(year - 2), [year - 1]: past(year - 1), ...bundle.league.records.seasons };
  const text = JSON.stringify(bundle);
  const { core, order, parts } = splitBundle(bundle);
  assert.equal(JSON.stringify(bundle), text, '分けても元の一式を変えない');
  // 部分は数の行を詰めて書く（`recordPacking.mjs`）ので、戻してから見る
  const pastGamesOf = unpackPastGames(JSON.parse(JSON.stringify(parts.pastGames)));
  const recordsOf = unpackRecords(JSON.parse(JSON.stringify(parts.records)));
  assert.deepEqual(Object.keys(pastGamesOf).map(Number).sort(), [year - 2, year - 1], '終わった年だけを分ける');
  assert.equal(recordsOf.seasons[year - 1].games, PAST_GAMES, '記録には印を残す');
  if (recordsOf.seasons[year]) assert.notEqual(recordsOf.seasons[year].games, PAST_GAMES, '今季は分けない');
  const back = assembleBundle(JSON.parse(JSON.stringify(core)), order, JSON.parse(JSON.stringify(parts)));
  assert.equal(JSON.stringify(back), text, '戻すと1文字も違わない（キーの順も）');
  // 軽い読み: 終わった年の試合に触ったら全体を読み直す。触らなければ印のまま保存できる
  const refs = Object.fromEntries(Object.keys(parts).map((n) => [n, {}]));
  const light = () => assembleLight(JSON.parse(JSON.stringify(core)), order, lightParts(parts), refs);
  {
    const run = light();
    assert.throws(() => Object.keys(run.bundle.league.records.seasons[year - 1].games), NeedsFullWorld);
    assert.ok(run.tracker.touched, '終わった年の試合に触った印が付かない');
  }
  {
    const run = light();
    // 選手の記録（終わった年の players）は読める
    assert.deepEqual(run.bundle.league.records.seasons[year - 1].players, {});
    const out = run.inspect(run.bundle);
    assert.ok(out, '終わった年に触れなければ軽い読みのまま保存できる');
    assert.equal(unpackRecords(out.records).seasons[year - 1].games, PAST_GAMES, '保存する記録で番人を印に戻す');
    assert.equal(run.bundle.league.records.seasons[year - 1].games === PAST_GAMES, false, '生きた記録を書き換えた');
  }
  {
    const run = light();
    run.bundle.league.records.seasons[year - 1].games = {};
    assert.equal(run.inspect(run.bundle), null, '終わった年の試合を差し替えたのに軽い読みのまま保存した');
  }
}

// --- 記録の数の行は詰めて保存する（監査 2026-12-04 B3。`recordPacking.mjs`）
//     詰めて戻すと1文字も違わない（鍵の順・後から足した鍵・数でない値・元から配列の値も）
{
  const line = (keys, f = () => 0) => Object.fromEntries(keys.map((k, i) => [k, f(k, i)]));
  const bat = ['games', 'atBats', 'hits', 'homeruns'];
  const pit = ['games', 'wins', 'inningsPitched'];
  const row = (id, extra = {}) => ({
    id,
    key: `T:${id}:名前`,
    name: '名前',
    batting: line(bat, (k, i) => (id + i) % 3),
    pitching: line(pit),
    ...extra,
  });
  const records = {
    version: 1,
    seasons: {
      2: {
        year: 2,
        complete: true,
        players: {
          p1: {
            key: 'p1',
            stats: { batting: line(bat, () => 1.5), pitching: line(pit) },
            splits: { batting: { vsL: line(['pa', 'hits'], () => -1) }, pitching: {} },
            games: [{ gameId: 'g1', atBats: 3, hits: 1 }],
          },
        },
        games: {
          g1: {
            gameId: 'g1',
            teams: {
              T: [
                row(1),
                row(2, { batting: { ...line(bat), completeGames: 0 } }), // 後から足した鍵（別の形）
                row(3, { batting: { games: 1, note: null } }), // 数でない値は詰めない
                row(4, { pitching: [1, 2] }), // 元から配列（ふつうは無い）
                row(5, { pitching: { games: Infinity } }), // JSON にすると null になる値は詰めない
                row(6, { pitching: { '@array': 1 } }), // 包みと同じ形のオブジェクト
              ],
              U: 'そのまま',
            },
            plays: { '1t': [[1, '振']] },
          },
          g2: '印',
        },
      },
      1: { year: 1, games: PAST_GAMES, players: {} },
    },
  };
  const text = JSON.stringify(records);
  const packed = packRecords(records);
  assert.equal(JSON.stringify(records), text, '詰めても元の記録を変えない');
  assert.ok(isPackedPart(packed), '詰めた部分の印');
  assert.ok(JSON.stringify(packed).length < text.length, '詰めると小さくなる');
  assert.equal(JSON.stringify(unpackRecords(JSON.parse(JSON.stringify(packed)))), text, '詰めて戻すと1文字も違わない');
  // 前の形（詰めていない部分）はそのまま通す
  assert.equal(JSON.stringify(unpackRecords(JSON.parse(text))), text, '詰めていない記録はそのまま');
  // 終わった年の試合の部分
  const past = { 1: records.seasons[2].games };
  const pastText = JSON.stringify(past);
  const packedPast = packPastGames(past);
  assert.equal(JSON.stringify(past), pastText);
  assert.equal(JSON.stringify(unpackPastGames(JSON.parse(JSON.stringify(packedPast)))), pastText, '終わった年の試合も1文字も違わない');
  // 形の番号が表に無いなど、壊れた部分は黙って読まずに止める
  const broken = JSON.parse(JSON.stringify(packed));
  broken['@lineShapes'] = [];
  assert.throws(() => unpackRecords(broken), /形/);
}

// --- 前の形（形式2・3）の保存も、そのまま全体・軽い読みで戻る（監査 2026-11-20）
//     形式3 … `@schedule` の印が無い芯（今季の試合結果を日程と結果の両方に書いていた）
//     形式2 … それに加えて、終わった年の試合の記録も記録の部分に入ったまま（pastGames が無い）
//     ⚠ 印を戻す側（`unpackResults`）は印の無い芯をそのまま通すこと。日程に同じ id の試合が
//        2つあり、後の方に結果が無くても、結果のある方を引くこと（印にする側と同じ引き方）
{
  const bundle = await store.read();
  const season = bundle.league.season;
  const year = season.year;
  const games = season.schedule.slice(0, 2);
  games[0].result = { homeScore: 4, awayScore: 2, decisions: {}, pitcherChanges: [] };
  games[1].result = { homeScore: 1, awayScore: 0, decisions: {}, pitcherChanges: [] };
  season.results = games.map((g) => ({ gameId: g.id, date: g.date, home: g.home, away: g.away, result: g.result }));
  const past = (y) => ({ year: y, players: {}, games: { 1: { gameId: 1, teams: {} } }, complete: true });
  bundle.league.records ||= { version: 1, seasons: {} };
  bundle.league.records.seasons = { [year - 1]: past(year - 1), ...bundle.league.records.seasons };
  const text = JSON.stringify(bundle);
  const split = splitBundle(bundle);
  // 形式3の芯: 印を中身に戻して書いてあった形
  const core3 = JSON.parse(JSON.stringify(split.core));
  core3.league.season.results = core3.league.season.results.map((entry, i) =>
    entry.result === SAME_AS_SCHEDULE ? { ...entry, result: JSON.parse(JSON.stringify(games[i].result)) } : entry,
  );
  assert.equal(JSON.stringify(core3).includes(SAME_AS_SCHEDULE), false, '前提: 形式3の芯に印が無い');
  const parts3 = JSON.parse(JSON.stringify(split.parts));
  assert.ok(parts3.pastGames, '前提: 形式3は終わった年の試合を分けてある');
  const parts2 = JSON.parse(JSON.stringify({ ...split.parts, records: bundle.league.records }));
  delete parts2.pastGames;
  for (const [format, parts] of [[3, parts3], [2, parts2]]) {
    assert.ok(isSplitSnapshot({ snapshotFormat: format }), `形式${format}を分けた形として読む`);
    const back = assembleBundle(JSON.parse(JSON.stringify(core3)), split.order, JSON.parse(JSON.stringify(parts)));
    assert.equal(JSON.stringify(back), text, `形式${format}を全体で戻すと1文字も違わない`);
    const refs = Object.fromEntries(Object.keys(parts).map((n) => [n, {}]));
    const run = assembleLight(
      JSON.parse(JSON.stringify(core3)),
      split.order,
      lightParts(parts),
      refs,
    );
    assert.deepEqual(
      run.bundle.league.season.results.map((r) => r.result),
      games.map((g) => g.result),
      `形式${format}の軽い読みで今季の結果がそのまま読める`,
    );
    if (format === 2)
      assert.deepEqual(run.bundle.league.records.seasons[year - 1].games, past(year - 1).games, '形式2の軽い読みで終わった年の試合が読める');
    // 保存し直すと今の形（印で1回だけ書く）になる
    const saved = run.inspect(run.bundle);
    assert.ok(saved, `形式${format}を軽い読みのまま保存できる`);
    assert.deepEqual(
      saved.core.league.season.results.map((r) => r.result),
      [SAME_AS_SCHEDULE, SAME_AS_SCHEDULE],
      `形式${format}を保存し直すと二重持ちを印にする`,
    );
  }
  // 日程に同じ id の試合が2つ（後の方は結果なし）でも、印は結果のある方へ戻す
  const dup = JSON.parse(JSON.stringify(split.core));
  dup.league.season.schedule.push({ ...dup.league.season.schedule[0], result: null });
  const back = assembleBundle(dup, split.order, JSON.parse(JSON.stringify(split.parts)));
  assert.deepEqual(back.league.season.results[0].result, games[0].result, '同じ id の後の試合（結果なし）を引いた');
}

// --- 軽い読みの番人
{
  const bundle = await store.read();
  const { core, order, parts } = splitBundle(bundle);
  const refs = Object.fromEntries(Object.keys(parts).map((n) => [n, {}]));
  const fresh = () =>
    assembleLight(JSON.parse(JSON.stringify(core)), order, lightParts(parts), refs);
  const names = bundle.league.season.settings.teamNames;
  const outside = Object.keys(parts.world.teams)[0];
  const touches = [
    ['リーグ外の球団', (b) => b.league.game.teams[outside]],
    ['球団の一覧', (b) => Object.keys(b.league.game.teams)],
    ['球団の有無', (b) => outside in b.league.game.teams],
    ['高校生の母集団', (b) => b.league.game.pools.highSchool],
    ['世界', (b) => JSON.stringify(b.league.game.world)],
    ['球団の追加', (b) => { b.league.game.teams.新球団 = {}; }],
  ];
  for (const [label, touch] of touches) {
    const run = fresh();
    assert.throws(() => touch(run.bundle), NeedsFullWorld, `${label}に触れたら止まる`);
    assert.ok(run.tracker.touched, `${label}: 印が残る`);
    assert.equal(run.inspect(run.bundle), null, `${label}: 軽い読みのまま保存しない`);
  }
  // 番人は元の形（配列かどうか）を名乗る。`Array.isArray` は番人を通らないので、違うと黙って分岐が変わる
  {
    const run = fresh();
    for (const key of ['pools', 'world', 'released'])
      assert.equal(Array.isArray(run.bundle.league.game[key]), Array.isArray(bundle.league.game[key]), `${key} の形`);
    assert.equal(run.tracker.touched, null, '形を見るだけでは触れたことにならない');
  }
  // null などの値は部分に出さず芯に残す（番人に差し替えると真偽が逆になる）
  {
    const odd = structuredClone(bundle);
    odd.league.game.released = null;
    odd.backup = null;
    const split = splitBundle(odd);
    assert.equal(split.core.league.game.released, null);
    assert.equal(split.core.backup, null);
    assert.equal(split.parts.backup, undefined);
    const oddRefs = Object.fromEntries(Object.keys(split.parts).map((n) => [n, {}]));
    const run = assembleLight(JSON.parse(JSON.stringify(split.core)), split.order, lightParts(split.parts), oddRefs);
    assert.equal(run.bundle.league.game.released, null, 'null は null のまま見える');
    assert.equal(run.bundle.backup, null);
    run.bundle.league.revision += 1;
    const out = run.inspect(run.bundle);
    assert.ok(out, 'null の項目があっても軽い読みのまま保存できる');
    assert.equal(out.core.league.game.released, null);
    assert.equal(out.core.backup, null);
    odd.league.revision += 1;
    assert.equal(
      JSON.stringify(assembleBundle(JSON.parse(JSON.stringify(out.core)), out.order, { ...split.parts, records: out.records })),
      JSON.stringify(odd),
      'null の項目も元どおりに戻る',
    );
  }
  // 例外を握りつぶしても印は残る
  const swallowed = fresh();
  try { swallowed.bundle.league.game.pools.x; } catch {}
  assert.equal(swallowed.inspect(swallowed.bundle), null, '握りつぶしても軽い読みのまま保存しない');
  // 複製は番人を通らずに落ちる（保存側が DataCloneError を見てやり直す）
  assert.throws(() => structuredClone(fresh().bundle.league), (e) => e.name === 'DataCloneError');
  // リーグの球団・手続きなどは自由に読み書きでき、保存する芯に入る
  const ok = fresh();
  ok.bundle.league.game.teams[names[0]].strategy = { batting: 'aggressive' };
  ok.bundle.league.revision += 1;
  assert.equal(names.every((n) => n in ok.bundle.league.game.teams), true);
  const prepared = ok.inspect(ok.bundle);
  assert.ok(prepared, '世界に触れなければ軽い読みのまま保存できる');
  assert.equal(prepared.core.league.game.teams[names[0]].strategy.batting, 'aggressive');
  assert.equal(prepared.core.league.revision, bundle.league.revision + 1);
  assert.equal(prepared.core.league.game.pools, undefined, '芯に番人を書き出さない');
  const merged = assembleBundle(JSON.parse(JSON.stringify(prepared.core)), prepared.order, { ...parts, records: prepared.records });
  bundle.league.game.teams[names[0]].strategy = { batting: 'aggressive' };
  bundle.league.revision += 1;
  assert.equal(JSON.stringify(merged), JSON.stringify(bundle), '軽い読みの保存を戻すと、全体で書いたのと同じ');
  // リーグを差し替えたら軽い読みのまま保存しない（全体で分け直す）
  const replaced = fresh();
  replaced.bundle.league = { ...replaced.bundle.league };
  assert.equal(replaced.inspect(replaced.bundle), null);
}

// --- 命令: 世界を読まない命令は軽い読みのまま、読む命令は全体でやり直して正しく済む
{
  for (let phase = 0; phase < 2; phase++)
    for (const user of ['a', 'b']) {
      const defaults = await service.defaults(user, sessions[user]);
      // ⚠ 標準案は芯だけで作れる（世界・記録を読まない）。全体を読んで作ったものと同じ
      assert.equal(store.lastReadMode, 'light', '標準案のために世界まるごとを読んでいる');
      const wholeService = new LeagueService({ read: () => store.read() }, { local: true, adminId: 'a', members: [] });
      assert.deepEqual(defaults, await wholeService.defaults(user, sessions[user]), '芯だけで作った標準案が全体のときと違う');
      await send(user, 'submit', {
        phaseId: defaults.phaseId,
        plan: defaults.plan,
        ready: false,
        baseSubmission: (await service.view(user, sessions[user])).phase.submission,
      });
      assert.equal(store.lastMode, 'full', '提出は世界を読む（最初から全体で読む）');
      await send(user, 'submit', {
        phaseId: defaults.phaseId,
        plan: defaults.plan,
        ready: true,
        baseSubmission: (await service.view(user, sessions[user])).phase.submission,
      });
    }
  const view = await service.view('a', sessions.a);
  assert.equal(view.status, 'running', '全員の決定で手続きが解決する（世界を読むので全体でやり直す）');
  const before = await store.read();
  const lineup = view.lineup;
  const swapped = {
    ...lineup,
    battingOrder: lineup.battingOrder.map((e, i, all) => ({ ...e, battingOrder: all.length - i })),
    baseLineup: lineup,
  };
  await send('a', 'lineup', swapped);
  assert.equal(store.lastMode, 'light', '編成の保存は世界を読まない');
  // ⚠ 送る項目は `applyProfile` が読む `teamName` / `playerName`。以前は
  //    `displayName` / `label` を送っていて何も変わらず、検査が空振りしていた
  await send('a', 'profile', { teamName: '分割検査', playerName: 'A' });
  assert.equal(store.lastMode, 'light', '名前の変更は世界を読まない');
  {
    const renamed = (await store.read()).league.members.find((m) => m.userId === 'a');
    assert.equal(renamed.displayName, '分割検査', '前提: 名前の変更が届いている');
    assert.equal(renamed.label, 'A', '前提: 呼び名の変更が届いている');
  }
  const after = await store.read();
  const { parts: beforeParts } = splitBundle(before);
  const { parts: afterParts } = splitBundle(after);
  assert.equal(JSON.stringify(afterParts.world), JSON.stringify(beforeParts.world), '軽い読みの保存で世界が変わらない');
  assert.deepEqual(
    (await service.view('a', sessions.a)).lineup.battingOrder.map((e) => e.playerId),
    swapped.battingOrder.map((e) => e.playerId),
    '軽い読みで保存した編成が読み直しで残る',
  );
  // ⚠ 守備位置の変更は世界を読む（`loadLeagueWorld`）。全体の印が無いと、
  //    軽く読んで番人に触り、毎回2回読んでいた
  {
    const league = (await store.read()).league;
    const me = league.members.find((m) => m.userId === 'a');
    const outfielder = league.game.teams[me.teamName].players.find(
      (p) => p.isActive !== false && ['left', 'center', 'right'].includes(p.position),
    );
    await send('a', 'convert', {
      playerId: outfielder.id,
      position: outfielder.position === 'left' ? 'right' : 'left',
    });
    assert.equal(store.lastMode, 'full', '守備位置の変更は世界を読む');
    assert.equal(store.lastAttempts, 1, '守備位置の変更を軽く読んでから全体で読み直している');
  }
  // 世界に触る処理を、全体の印なしで渡しても正しく済む（やり直し）
  const hsBefore = after.league.game.pools.highSchool.players.length;
  await store.transaction((b) => {
    b.league.game.pools.highSchool.players.pop();
    b.league.revision += 1;
  });
  assert.equal(store.lastMode, 'full');
  assert.equal((await store.read()).league.game.pools.highSchool.players.length, hsBefore - 1, 'やり直した全体の変更が残る');
  // 例外を握りつぶして世界に触っても、全体でやり直す（軽い読みの途中の変更は捨てる）
  let attempts = 0;
  await store.transaction((b) => {
    attempts++;
    b.league.notices.unshift({ type: 'parts-check', attempt: attempts });
    try { b.league.game.world.universityLeagues; } catch {}
  });
  assert.equal(attempts, 2, '握りつぶしても全体でやり直す');
  assert.equal((await store.read()).league.notices.filter((n) => n.type === 'parts-check').length, 1, '軽い読みの途中の変更は残らない');
  // 定期進行は最初から全体で読む
  now = new Date(Date.parse(view.nextAdvanceAt || now) + 60000).toISOString();
  await service.tick();
}

// --- 本番の保存（SupabaseStore）: Storage と RPC は手元のまねで動かす
{
  const objects = new Map();
  let row = { generation: 0, snapshot_path: null, previous_paths: [], sessions: {}, views: {} };
  let lease = null;
  const downloads = [];
  const uploads = [];
  const fetchImpl = async (url, options) => {
    const path = new URL(url).pathname;
    const body = options.headers['Content-Type'] === 'application/json' ? JSON.parse(options.body) : options.body;
    let value = null;
    if (path.endsWith('/online_claim')) {
      lease = body.p_token;
      value = [{ ...row }];
    } else if (path.endsWith('/online_release')) {
      lease = null;
    } else if (path.endsWith('/online_publish')) {
      assert.equal(lease, body.p_token);
      row = {
        generation: row.generation + 1,
        snapshot_path: body.p_path,
        previous_paths: [row.snapshot_path, ...row.previous_paths].filter(Boolean).slice(0, 2),
        views: body.p_views,
        sessions: body.p_sessions,
      };
      lease = null;
      value = true;
    } else if (path.endsWith('/online_control')) value = [row];
    else if (path === '/storage/v1/object/online-world') {
      for (const p of body.prefixes) objects.delete(p);
      value = {};
    } else if (path.startsWith('/storage/v1/object/online-world/')) {
      const key = path.split('/online-world/')[1];
      if (options.method === 'POST') {
        assert.ok(!objects.has(key));
        objects.set(key, body);
        uploads.push(key);
        value = {};
      } else {
        downloads.push(key);
        return objects.has(key) ? new Response(objects.get(key)) : new Response('{}', { status: 404 });
      }
    } else throw new Error(path);
    return new Response(JSON.stringify(value));
  };
  const supa = new SupabaseStore({ url: 'https://fixture.test', serviceKey: 'test-only', members: [{ userId: 'a' }], adminId: 'a', fetchImpl });
  // 古い形（bundle をまるごと1つ）を置いておく
  const legacy = await store.read();
  objects.set('snapshots/legacy.json.gz', gzipSync(JSON.stringify(legacy)));
  row.snapshot_path = 'snapshots/legacy.json.gz';
  assert.equal(JSON.stringify(await supa.read()), JSON.stringify(legacy), '古い形をそのまま読める');
  const team = legacy.league.members.find((m) => m.userId === 'a').teamName;
  const edit = (label) => (b) => {
    b.league.game.teams[team].strategy = { ...b.league.game.teams[team].strategy, note: label };
    b.league.revision += 1;
  };
  await supa.transaction(edit('1'));
  const first = JSON.parse(gunzipSync(objects.get(row.snapshot_path)));
  assert.equal(first.snapshotFormat, SNAPSHOT_FORMAT, '書くと分けた形になる');
  const worldPath = first.parts.world.path;
  const recordsPath = first.parts.records.path;
  const expected = structuredClone(legacy);
  expected.league.game.teams[team].strategy = { ...expected.league.game.teams[team].strategy, note: '1' };
  expected.league.revision += 1;
  assert.equal(JSON.stringify(await supa.read()), JSON.stringify(expected), '分けた形を読むと全体に戻る');
  downloads.length = 0;
  uploads.length = 0;
  await supa.transaction(edit('2'));
  assert.equal(downloads.some((p) => p === worldPath), false, '軽い読みでは世界を取りに行かない');
  assert.ok(downloads.includes(recordsPath), '記録はビューのために読む');
  assert.deepEqual(uploads.filter((p) => p.startsWith('parts/')), [], '変わらない部分は上げ直さない');
  const second = JSON.parse(gunzipSync(objects.get(row.snapshot_path)));
  assert.equal(second.parts.world.path, worldPath);
  assert.equal(second.parts.records.path, recordsPath);
  assert.ok(objects.get(row.snapshot_path).length * 3 < objects.get(worldPath).length, '芯は世界より十分小さい');
  assert.equal((await supa.read()).league.game.teams[team].strategy.note, '2');
  // 世界に触る命令は全体でやり直し、世界の部分を上げ直す。古い部分は3世代を過ぎたら消す
  await supa.transaction((b) => {
    b.league.game.pools.highSchool.players.pop();
    b.league.revision += 1;
  });
  const third = JSON.parse(gunzipSync(objects.get(row.snapshot_path)));
  assert.notEqual(third.parts.world.path, worldPath, '世界が変わったら上げ直す');
  assert.ok(objects.has(worldPath), '前の世代が指す部分は残す');
  for (let i = 3; i < 6; i++) await supa.transaction(edit(String(i)));
  assert.equal(objects.has(worldPath), false, '3世代より古い部分は消す');
  assert.ok(objects.has(third.parts.world.path), '今の世界は消さない');
  for (const p of [row.snapshot_path, ...row.previous_paths]) {
    const snap = JSON.parse(gunzipSync(objects.get(p)));
    for (const ref of Object.values(snap.parts)) assert.ok(objects.has(ref.path), '残す世代の部分はどれも残っている');
  }
  assert.equal((await supa.read()).league.game.teams[team].strategy.note, '5');
  // 画面の読み直し: 手元と同じ世代なら中身を送らない（`since`）。公開のたびに世代が上がる
  const viewer = new LeagueService(supa, { adminId: 'a', members: [{ userId: 'a' }] });
  // ⚠ 端末の記録は種類ごとの形（`{ web: id }`）。そのまま渡すと操作できない
  //    端末扱いになり（writable が常に false）、下の比較が空振りしていた
  const mySession = sessionIdsOf((await supa.read()).sessions.a)[0];
  const whole = await viewer.view('a', mySession);
  assert.ok(Number.isInteger(whole.viewGeneration) && whole.teamName, 'ビューに世代が載る');
  assert.equal(whole.writable, true, '前提: ログインした端末で読んでいる');
  const same = await viewer.view('a', mySession, whole.viewGeneration);
  assert.deepEqual(same, { unchanged: true, viewGeneration: whole.viewGeneration, writable: whole.writable }, '同じ世代なら中身を送らない');
  await supa.transaction(edit('6'));
  const next = await viewer.view('a', mySession, whole.viewGeneration);
  assert.equal(next.unchanged, undefined, '世代が変わったら中身を送る');
  assert.equal(next.viewGeneration, whole.viewGeneration + 1);
  // 今季の試合は試合 id 100 ごとの塊（記録の部分と記録の索引の両方）。1試合足しても、
  // 変わった塊だけ上げ直す（監査 2026-12-04 B3。前は記録と今季の索引をまるごと上げ直していた）
  {
    const box = (id) => ({
      gameId: id,
      date: { month: 4, day: 1 },
      home: team,
      away: team,
      homeScore: 1,
      awayScore: 0,
      teams: { [team]: [{ id: 1, key: `${team}:1:x`, name: 'x', batting: { games: 1, atBats: 4, hits: id % 3 }, pitching: { games: 0, wins: 0 } }] },
      plays: { '1t': [[1, '振', 0, 1, 0]] },
    });
    await supa.transaction((b) => {
      const season = (b.league.records.seasons[b.league.season.year] ||= { year: b.league.season.year, players: {}, games: {}, complete: false });
      season.games = {};
      for (let id = 1; id <= 250; id++) season.games[id] = box(id);
      season.games.p1 = box('p1'); // 数でない id（あれば）は最後の塊
      b.league.revision += 1;
    });
    const year = (await supa.read()).league.season.year;
    const snap = () => JSON.parse(gunzipSync(objects.get(row.snapshot_path)));
    const before = snap();
    const blockNames = Object.keys(before.parts).filter((n) => n.startsWith('games-')).sort();
    assert.deepEqual(blockNames, [`games-${year}-0`, `games-${year}-1`, `games-${year}-2`, `games-${year}-x`], '今季の試合を id 100 ごとの塊に分ける');
    const archiveBefore = structuredClone(row.views._records.games[year]);
    // （索引には今季の結果だけの試合も入るので、塊は記録より多いことがある）
    for (const block of ['0', '1', '2', 'x']) assert.ok(archiveBefore.blocks[block], `記録の索引も同じ塊に分ける（${block}）`);
    const read = await supa.read();
    assert.deepEqual(Object.keys(read.league.records.seasons[year].games), [...Array.from({ length: 250 }, (_, i) => String(i + 1)), 'p1'], '塊から戻すと元の並び');
    uploads.length = 0;
    downloads.length = 0;
    await supa.transaction((b) => {
      b.league.records.seasons[year].games[251] = box(251);
      b.league.revision += 1;
    });
    const after = snap();
    assert.ok(downloads.includes(before.parts[`games-${year}-0`].path), '今季の試合に触れたら塊まで読む');
    assert.equal(downloads.includes(before.parts.world.path), false, '軽い読みのまま（世界を読まない）');
    for (const block of ['0', '1', 'x'])
      assert.equal(after.parts[`games-${year}-${block}`].path, before.parts[`games-${year}-${block}`].path, `変わらない塊 ${block} を上げ直した`);
    assert.notEqual(after.parts[`games-${year}-2`].path, before.parts[`games-${year}-2`].path, '試合を足した塊を上げ直さない');
    // （試合を足すと、記録の部分に置く今季の試合の要約 `gamesDigest` が変わるので、記録は上げ直す。
    //   本当の試合の日は選手の成績も変わるので、どのみち上げ直している）
    // 試合に触れない軽い読み（編成の保存など）は、今季の試合の塊を読まずに前の塊をそのまま指す
    // （監査23 判断2。ビュー・索引は保存の時に作った要約で答える）
    downloads.length = 0;
    // （編成の保存と同じく、記録の索引は変わらない命令。索引の作り直しは全試合をなめる）
    await supa.transaction((b) => (edit('no-games')(b), { value: null, archiveUnchanged: true }));
    const kept = snap();
    assert.equal(downloads.some((p) => p.startsWith('parts/games-')), false, '試合に触れない軽い読みで今季の試合の塊を読んだ');
    for (const block of ['0', '1', '2', 'x'])
      assert.equal(kept.parts[`games-${year}-${block}`].path, after.parts[`games-${year}-${block}`].path, `読まなかった塊 ${block} の参照が変わった`);
    assert.ok(kept.parts.records.path !== undefined && JSON.stringify((await supa.read()).league.records.seasons[year].games[251]) === JSON.stringify(box(251)), '読まなかった塊が保存から消えた');
    const archiveAfter = row.views._records.games[year];
    for (const block of ['0', '1', 'x'])
      assert.equal(archiveAfter.blocks[block].path, archiveBefore.blocks[block].path, `記録の索引の変わらない塊 ${block} を上げ直した`);
    assert.notEqual(archiveAfter.blocks['2'].path, archiveBefore.blocks['2'].path);
    // 塊に分けた索引から、試合の一覧・1試合を読める（世界本体は読まない）
    downloads.length = 0;
    const info = await supa.readGameInfo('a', 251, year);
    assert.equal(info.gameId, 251, '塊に分けた索引から試合を読めない');
    assert.equal((await supa.readGameInfo('a', 7, year)).teams[team][0].batting.hits, 7 % 3, '前の塊の試合が戻らない');
    assert.ok(downloads.every((p) => p.startsWith('archives/')), '試合を開くのに世界本体を読んだ');
    // 前の世代の索引の塊は、3世代のうちは残し、それより古いものは消す
    for (let i = 0; i < 3; i++) await supa.transaction(edit(`blocks-${i}`));
    assert.equal(objects.has(archiveBefore.blocks['2'].path), false, '古い索引の塊を消していない');
    assert.ok(objects.has(archiveBefore.blocks['0'].path), '今も使う索引の塊を消した');
    for (const ref of Object.values(row.views._records.games[year].blocks)) assert.ok(objects.has(ref.path));
  }
}
// 監査（2026-11-18）: 印のまま残った記録を全体の保存に回したら、保存の前に止める
// （黙って飛ばすと終わった年の試合が部分に入らず、次に読むとき戻せなくなる）
assert.throws(
  () =>
    splitBundle({
      league: { season: { year: 3, settings: { teamNames: [] } }, game: { teams: {} }, records: { seasons: { 1: { year: 1, games: PAST_GAMES } } } },
      sessions: {},
    }),
  /印のまま/,
);
console.log('online-parts-check PASS（分けて戻すと一致・軽い読みの番人・命令ごとの読み方・本番の保存の世代と部分）');
