// 順位の推移グラフ（先方 Issue #26 の5）の答え合わせ。
//
// ⚠ **グラフの最後の日の順位・勝敗が、今の順位表（`view.standings` を部ごとに
//    `compareLeagueStanding` で並べたもの）と一致する**こと（全部の部で）。
//   node tools/sim-harness/online-standings-trend-check.mjs
import { quiet } from './lib/quiet.mjs';
import assert from 'node:assert/strict';
import {
  createLeague,
  defaultPhasePlan,
  submitPhase,
  advanceLeagueDay,
} from '../../server/leagueEngine.mjs';
import { standingsTrendOf, standingsTrendFor } from '../../server/standingsTrend.mjs';
import { compareLeagueStanding } from '../../src/online/pyramidLeague.js';
import { trendLines, dayRows } from '../../src/online/standingsTrend.js';

// 試合が1つも無ければ空
assert.deepEqual(standingsTrendOf([], { A: 'A' }), {});

let now = new Date('2026-10-28T00:00:00Z');
const league = quiet(() => createLeague({ members: [{ userId: 'a' }], now: now.toISOString() }));
const resolve = () => {
  for (const m of league.members)
    quiet(() =>
      submitPhase(
        league,
        m.userId,
        { phaseId: league.phase.id, plan: defaultPhasePlan(league, m.teamName), ready: true },
        now.toISOString(),
      ),
    );
};
let days = 0;
const played = () => (league.season.schedule || []).filter((g) => g.result).length;
while (days < 120 && played() < 120) {
  if (league.status === 'waiting') {
    resolve();
    continue;
  }
  now = new Date(now.getTime() + 4 * 3600000);
  quiet(() => advanceLeagueDay(league, `trend:${days}`, now.toISOString()));
  days++;
}
assert.ok(played() >= 30, `前提: 試合が足りない（${played()}試合）`);

const trend = standingsTrendFor(league);
assert.equal(standingsTrendFor(league), trend, '同じ状態では作り直さない（覚えておく）');
const leagueOf = Object.fromEntries(league.teams.map((t) => [t.name, t.league]));
let checked = 0;
for (const [id, series] of Object.entries(trend)) {
  const n = series.days.length;
  assert.ok(n > 0, `${id}: 日が無い`);
  for (const s of Object.values(series.teams)) {
    assert.equal(s.r.length, n);
    assert.equal(s.w.length, n);
    assert.equal(s.l.length, n);
  }
  // 日ごとに順位は 1..チーム数 の並べ替え
  for (let i = 0; i < n; i++) {
    const ranks = Object.values(series.teams).map((s) => s.r[i]).sort((a, b) => a - b);
    assert.deepEqual(ranks, ranks.map((_, k) => k + 1), `${id}: ${i}日目の順位が重なる`);
  }
  // 最後の日 = 今の順位表（レギュラーシーズン中）
  const table = league.season.standings
    .filter((s) => leagueOf[s.team] === id)
    .sort(compareLeagueStanding);
  const rows = dayRows(series, n - 1);
  if (league.season.schedule.every((g) => g.phase === 'regular_season' || !g.result)) {
    assert.deepEqual(
      rows.map((r) => [r.team, r.wins, r.losses]),
      table.map((s) => [s.team, s.wins, s.losses]),
      `${id}: グラフの右端が順位表と違う`,
    );
    checked++;
  }
  const lines = trendLines(series, 320, 190);
  for (const t of lines.teams)
    for (const p of t.points) assert.ok(p.x >= 0 && p.x <= 320 && p.y >= 0 && p.y <= 190, '点が枠の外');
}
assert.ok(Object.keys(trend).length >= 1, '部が無い');
console.log(`online-standings-trend-check OK（${Object.keys(trend).length}部・${checked}部を順位表と照合）`);
