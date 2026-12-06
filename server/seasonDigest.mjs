// ============================================================
// 今季の試合の要約（`gamesDigest`）。保存するとき、試合がそこにある（読んである）なら作って
// 記録の部分に一緒に置く（`snapshotParts.mjs` の `splitSeasonGamesWithDigest`）。
//
// ⚠ 監査23 判断2（いしだ「おすすめで」2026-12-05）: 軽い読み（編成の保存・任せ方・予告先発など）でも
//    今季の試合の塊を全部読んでいた（1年目の終盤で約10.7MB）。ビューと球団の索引が今季の試合を
//    なめる所は4つだけで、どれも試合が変わらない限り答えが変わらない。試合が増えるのは世界まで読む処理
//    （定期進行など）だけなので、そのとき作った答えを軽い読みで使う。
//    1. 球団の打率・防御率（`leagueBoard.teamSeasonStats`）… `teamTotals`・`ids`（`completeCoverage`）
//    2. 作戦別成績（`strategyStats`）… `strategy`（球団 → 答え）
//    3. 年の途中で移った人の球団ごとの成績（`teamSplitsOf`。球団史）… `splits`（移った人の鍵も持つ。
//       鍵が今と違えば使わない）
//    4. 直近の試合の本塁打・得点経過（`recentGames.mjs`）… `recent`（試合 id → 細目）
// ⚠ 答えは**同じ関数で**作る（書き写すと片方だけ直る）。試合から作ったビューと要約から作ったビューが
//    同じことは `online-light-games-check` が確かめる。
// ⚠ 要約で答えられないものは試合に触れてよい（保存側が試合まで読んでやり直す。遅くなるだけで正しい）
// ============================================================
import { seasonTeamTotals } from './leagueBoard.mjs';
import { strategyStats } from '../src/online/strategyStats.js';
import { teamSplitsOf, movedKeysOf } from '../src/online/recordStats.js';
import { ownGamesByDate } from './starterPicks.mjs';
import { recentGameDetail } from './recentGames.mjs';

/** 要約の形の版（形を変えたら上げる。違う版の要約は使わない） */
export const SEASON_DIGEST_VERSION = 1;
/** 直近の試合の細目を持っておく数（球団ごと。ホームの「直近」は5試合） */
const RECENT_KEEP = 8;

/**
 * 今季の試合の要約を作る。`games` は読んである今季の試合（id → 箱）、`season` はその年の記録、
 * `league` は日程・球団の一覧を引く元。今季でない年・試合の無い年は null。
 */
export function seasonDigestFor(league, season, games) {
  if (!league?.season || Number(season?.year) !== league.season.year) return null;
  if (!games || typeof games !== 'object' || Array.isArray(games)) return null;
  const teams = new Set();
  for (const game of Object.values(games)) {
    if (game?.home) teams.add(game.home);
    if (game?.away) teams.add(game.away);
  }
  const strategy = {};
  for (const name of teams) {
    const stats = strategyStats(games, name);
    if (stats) strategy[name] = stats;
  }
  // 直近の試合の細目は、いま試合がある状態で `recentGameDetail` を呼んで作る（ビューと同じ関数）
  const recent = {};
  const view = { ...league, records: { ...league.records, seasons: { ...league.records?.seasons, [season.year]: { ...season, games } } } };
  for (const name of league.season.settings?.teamNames || []) {
    const played = ownGamesByDate(league.season.schedule, name).filter((g) => g.result);
    for (const g of played.slice(-RECENT_KEEP)) recent[String(g.id)] = recentGameDetail(view, g);
  }
  return {
    version: SEASON_DIGEST_VERSION,
    ids: Object.keys(games),
    teamTotals: seasonTeamTotals(games),
    strategy,
    splits: { moved: movedKeysOf(season), value: teamSplitsOf({ ...season, games }) },
    recent,
  };
}

/** 保存してあった要約を使ってよいか（版が同じ形） */
export const usableDigest = (digest) =>
  !!digest && typeof digest === 'object' && digest.version === SEASON_DIGEST_VERSION && Array.isArray(digest.ids);
