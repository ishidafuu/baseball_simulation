// ============================================================
// 順位の推移（先方 Issue #26 の5）。試合の終わった日ごとに、部ごとの順位を並べ直す。
//
// ⚠ 保存は足さない。`league.season.schedule` の各試合の `result` から作る（レギュラーシーズンだけ。
//    順位表の `updateStandings` はプレーオフの試合を数えない）。
// ⚠ 勝率・同率の並べ方は**今の順位表と同じ関数**（`standingWinRate`・`compareLeagueStanding`）。
//    別の式を書くと、グラフの右端と順位表が食い違う。
// ⚠ 乱数を引かない。同じ日程からは同じ結果。
// ============================================================
import { PYRAMID_LEAGUES, compareLeagueStanding } from '../src/online/pyramidLeague.js';
import { SEASON_PHASES, standingWinRate } from '../src/season/seasonManager.js';

const dayKey = (d) => (d?.month || 0) * 100 + (d?.day || 0);
const orderKey = (d) => (d?.year || 0) * 10000 + dayKey(d);

/**
 * @param schedule `league.season.schedule`
 * @param teamLeagues `{ 球団: 部の鍵 }`
 * @returns `{ [部の鍵]: { days: [月*100+日], teams: { 球団: { r: [順位], w: [勝], l: [敗] } } } }`
 *   `days` と各配列は同じ長さ。試合が1つも終わっていなければ空の `{}`
 */
export function standingsTrendOf(schedule = [], teamLeagues = {}) {
  const played = (schedule || [])
    .filter(
      (g) =>
        g?.phase === SEASON_PHASES.REGULAR_SEASON &&
        g.result &&
        g.date &&
        g.home !== 'TBD' &&
        g.away !== 'TBD',
    )
    .sort((a, b) => orderKey(a.date) - orderKey(b.date) || (a.id || 0) - (b.id || 0));
  if (!played.length) return {};

  const record = {};
  for (const team of Object.keys(teamLeagues)) record[team] = { team, wins: 0, losses: 0, draws: 0, winRate: 0 };
  const out = {};
  for (const league of PYRAMID_LEAGUES) {
    const names = Object.keys(teamLeagues).filter((t) => teamLeagues[t] === league.id);
    if (!names.length) continue;
    out[league.id] = {
      days: [],
      teams: Object.fromEntries(names.map((t) => [t, { r: [], w: [], l: [] }])),
    };
  }

  const snapshot = (day) => {
    for (const series of Object.values(out)) {
      const names = Object.keys(series.teams);
      const rows = names.map((t) => record[t]).sort(compareLeagueStanding);
      series.days.push(day);
      rows.forEach((row, i) => {
        const s = series.teams[row.team];
        s.r.push(i + 1);
        s.w.push(row.wins);
        s.l.push(row.losses);
      });
    }
  };

  let current = null;
  let currentDay = 0;
  for (const g of played) {
    const key = orderKey(g.date);
    if (current != null && key !== current) snapshot(currentDay);
    current = key;
    currentDay = dayKey(g.date);
    const { homeScore: h, awayScore: a } = g.result;
    const home = record[g.home];
    const away = record[g.away];
    if (!home || !away) continue;
    if (h > a) {
      home.wins++;
      away.losses++;
    } else if (a > h) {
      away.wins++;
      home.losses++;
    } else {
      home.draws++;
      away.draws++;
    }
    home.winRate = standingWinRate(home);
    away.winRate = standingWinRate(away);
  }
  if (current != null) snapshot(currentDay);
  return out;
}

const cache = new WeakMap();
/** リーグが変わるまで覚えておく（日ごとに全試合をなめ直すので、参加者の人数ぶん作らない） */
export function standingsTrendFor(l) {
  const d = l.season?.currentDate;
  const key = `${l.revision}:${d?.month}:${d?.day}`;
  const hit = cache.get(l);
  if (hit?.key === key) return hit.value;
  const teamLeagues = Object.fromEntries((l.teams || []).map((t) => [t.name, t.league]));
  const value = standingsTrendOf(l.season?.schedule, teamLeagues);
  cache.set(l, { key, value });
  return value;
}
