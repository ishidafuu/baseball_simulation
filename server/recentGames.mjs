// ============================================================
// 直近の試合の細目（本塁打と「何号」・回ごとの得点経過）。ホームの「直近」とアプリの速報再生が使う。
// ⚠ 記録（`league.records` の今季の試合）から引く。軽い読みで試合を読んでいなければ、
//    保存の時に作った要約（`server/seasonDigest.mjs` の `recent`）から出す。要約に無い試合は記録を引く
//    （番人に触れて、保存側が試合まで読んでやり直す）
// ============================================================
import { seasonDigestOf } from './storage/seasonGuard.mjs';

/**
 * その試合の本塁打（打った人と「何号」）。
 *
 * ⚠ **記録（`league.records`）から引く**。日程の `result` には打席の中身が
 *    残っていない（1試合100KBになるので削っている）。
 * ⚠ 何号かは記録を取ったときに置いた `seasonHomeruns`（その試合までの通算）。
 *    古い試合には無いので、そのときは番号を付けずに名前だけ返す。
 * ⚠ 1試合に2本なら `通算-1号` と `通算号`。
 * ⚠ **多すぎたら切る**。ホームの枠は決まっているので、4本以上は数だけ添える。
 */
export function homerunsOf(league, game, year) {
  const box = league.records?.seasons?.[year]?.games?.[game.id];
  if (!box?.teams) return null;
  // ⚠ 記録がある試合は**本塁打0でも空の配列**を返す（画面が「なし」と出せる。
  //    null は「記録そのものが無い試合」）
  const hit = [];
  for (const [teamName, lines] of Object.entries(box.teams))
    for (const line of lines) {
      const n = line.batting?.homeruns || 0;
      if (!n) continue;
      for (let i = 0; i < n; i += 1)
        hit.push({
          name: line.name,
          team: teamName,
          number: line.seasonHomeruns
            ? line.seasonHomeruns - (n - 1 - i)
            : null,
        });
    }
  return hit;
}

/** 直近の試合1つの細目 `{ homeruns, scoring }`（記録の無い試合はどちらも null） */
export function recentGameDetail(league, game) {
  const year = league.season.year;
  const games = league.records?.seasons?.[year]?.games;
  const recent = seasonDigestOf(games)?.recent;
  if (recent && Object.hasOwn(recent, String(game.id))) return recent[String(game.id)];
  return {
    homeruns: homerunsOf(league, game, year),
    scoring: games?.[game.id]?.scoring || null,
  };
}
