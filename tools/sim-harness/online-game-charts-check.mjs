// 試合結果の図（打席ごとの結果のマス目・打球図）の数の答え合わせ。先方 Issue #23。
//   node tools/sim-harness/online-game-charts-check.mjs
// ⚠ 見るのは「マス目の数＝打席の行の数」「マス目の安打・四死球の数＝箱の成績」「打球の点が図の中に収まる」
//    「本塁打はフェンスの外」「古い試合（打席・打球の記録なし）は描かずに済む」。
import { quiet } from './lib/quiet.mjs';
import assert from 'node:assert/strict';
import { createLeague, defaultPhasePlan, submitPhase, advanceLeagueDay } from '../../server/leagueEngine.mjs';
import { plateGrid, hasPlateGrid, battedBalls, hasBattedBalls, placeOf, ballsOf, SPRAY_REACH } from '../../src/online/gameCharts.js';
import { fenceOf } from '../../src/online/look/motionField.js';

// ① 古い試合: 打席も打球も無ければ図は描かない（落ちない）
{
  const old = { home: 'H', away: 'A', teams: { H: [], A: [] } };
  assert.equal(hasPlateGrid(old), false, '打席の記録が無いのにマス目を出そうとしている');
  assert.equal(hasBattedBalls(old), false, '打球の記録が無いのに打球図を描こうとしている');
  const three = { ...old, plays: { '1t': [[0, '振', 0], [1, '凡', 0]] }, teams: { H: [], A: [{ name: 'あ' }, { name: 'い' }] } };
  assert.equal(hasPlateGrid(three), true);
  assert.equal(hasBattedBalls(three), false, '打球の無い行から打球を作っている');
  assert.equal(plateGrid(three).A.reduce((n, r) => n + r.cells.length, 0), 2);
}
// ② 作った記録: 走塁の行はマスにしない・本塁打は外野の外・向きで左右が決まる
{
  const game = {
    home: 'H',
    away: 'A',
    teams: { A: [{ name: 'あ', battingOrder: 1 }, { name: 'い', battingOrder: 2 }], H: [{ name: 'う', battingOrder: 1 }] },
    plays: {
      '1t': [
        [0, '本', 1, 0, 0, 8, 0, 120, 30],
        [null, '走', 1, 0],
        [1, '凡', 0, 1, 0, 7, -30, 60, 40],
      ],
      '1b': [[0, '安', 0, 0, 1, 9, 20, 70, 12]],
    },
  };
  const grid = plateGrid(game);
  assert.deepEqual(grid.A.map((r) => r.cells.length), [1, 1], '走塁の行がマスになっている');
  assert.equal(grid.A[0].cells[0].tone, 'hit');
  assert.equal(grid.A[1].cells[0].tone, 'out');
  const balls = battedBalls(game);
  assert.equal(balls.length, 3);
  const [homer, fly, hit] = balls.map((b) => ({ b, p: placeOf(b) }));
  assert.ok(Math.hypot(...homer.p) > fenceOf(0), '本塁打がフェンスの内側に居る');
  assert.ok(fly.p[0] < 0, '左翼方向（向きが負）の打球が左に居ない');
  assert.ok(hit.p[0] > 0, '右翼方向の打球が右に居ない');
  assert.equal(ballsOf(balls, 'H').length, 1);
  assert.equal(ballsOf(balls, 'all').length, 3);
}

// ②' 途中で退いた先発（箱の打順が 0）は、出た順の打順に並び、代打がその下に来る（一番下に回らない）
{
  const team = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => ({ name: `先${n}`, battingOrder: n }));
  team[2] = { name: '先3', battingOrder: 0 };
  team.push({ name: '代3', battingOrder: 3 });
  const rows = [0, 1, 2, 3, 4, 5, 6, 7, 8, 0, 1, 9].map((i) => [i, '凡', 0, 1]);
  const game = { home: 'H', away: 'A', teams: { A: team, H: [] }, plays: { '1t': rows.slice(0, 9), '2t': rows.slice(9) } };
  const grid = plateGrid(game).A;
  assert.deepEqual(
    grid.map((r) => r.name),
    ['先1', '先2', '先3', '代3', '先4', '先5', '先6', '先7', '先8', '先9'],
    '退いた先発・代打の並びが打順どおりでない',
  );
  assert.ok(grid.every((r) => r.order >= 1 && r.order <= 9), '打順が 1〜9 の外の行がある');
}

// ③ 本物の試合: 全試合で数が合う
let now = new Date('2026-10-28T00:00:00Z');
const league = quiet(() => createLeague({ members: [{ userId: 'a' }], now: now.toISOString() }));
const resolve = () => {
  for (const m of league.members)
    quiet(() =>
      submitPhase(league, m.userId, { phaseId: league.phase.id, plan: defaultPhasePlan(league, m.teamName), ready: true }, now.toISOString()),
    );
};
let days = 0;
const gamesOf = () => league.records?.seasons?.[league.season.year]?.games || {};
while (days < 80 && Object.keys(gamesOf()).length < 12) {
  if (league.status === 'waiting') {
    resolve();
    continue;
  }
  now = new Date(now.getTime() + 4 * 3600000);
  quiet(() => advanceLeagueDay(league, `charts:${days}`, now.toISOString()));
  days++;
}
const games = Object.values(gamesOf());
assert.ok(games.length >= 6, `前提: 試合が足りない（${games.length}試合）`);

let cells = 0;
let dots = 0;
let homers = 0;
for (const game of games) {
  assert.ok(hasPlateGrid(game), `${game.gameId} にマス目の元が無い`);
  const grid = plateGrid(game);
  for (const team of [game.away, game.home]) {
    const rows = grid[team];
    const total = rows.reduce((n, r) => n + r.cells.length, 0);
    // 打席の行（打者が居る行）の数
    const half = team === game.home ? 'b' : 't';
    const expected = Object.entries(game.plays)
      .filter(([key]) => key.endsWith(half))
      .reduce((n, [, list]) => n + list.filter((r) => r[0] != null).length, 0);
    assert.equal(total, expected, `${game.gameId} ${team}: マスの数${total}が打席の行${expected}と違う`);
    cells += total;
    assert.ok(rows.every((r) => r.order >= 1 && r.order <= 9), `${game.gameId} ${team}: 打順が 1〜9 の外の行がある（退いた選手が一番下に回る）`);
    // 安打の数は箱の成績と同じ
    const hits = rows.reduce((n, r) => n + r.cells.filter((c) => c.tone === 'hit').length, 0);
    const boxHits = (game.teams[team] || []).reduce((n, p) => n + (p.batting?.hits || 0), 0);
    assert.equal(hits, boxHits, `${game.gameId} ${team}: マスの安打${hits}が箱の安打${boxHits}と違う`);
    // 本塁打も同じ
    const hr = rows.reduce((n, r) => n + r.cells.filter((c) => c.code === '本').length, 0);
    const boxHr = (game.teams[team] || []).reduce((n, p) => n + (p.batting?.homeruns || 0), 0);
    assert.equal(hr, boxHr, `${game.gameId} ${team}: マスの本塁打${hr}が箱の本塁打${boxHr}と違う`);
  }
  assert.ok(hasBattedBalls(game), `${game.gameId} に打球が無い`);
  for (const ball of battedBalls(game)) {
    const [x, y] = placeOf(ball);
    assert.ok(Math.abs(x) <= SPRAY_REACH && y >= 0 && y <= SPRAY_REACH, `${game.gameId}: 打球の点が図の外: ${x},${y}`);
    if (ball.kind === 'homer') {
      homers += 1;
      assert.ok(Math.hypot(x, y) > fenceOf(ball.dir), `${game.gameId}: 本塁打がフェンスの内側`);
    } else assert.ok(Math.hypot(x, y) <= fenceOf(ball.dir), `${game.gameId}: ${ball.text}がフェンスの外`);
    dots += 1;
  }
}
console.log(`online-game-charts-check OK（${games.length}試合・マス${cells}・打球${dots}・本塁打${homers}）`);
