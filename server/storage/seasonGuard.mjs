// ============================================================
// 軽い読みで読まなかった今季の試合（番人）と、その要約（`gamesDigest`）を結び付ける置き場。
//
// ⚠ 監査23 判断2（いしだ「おすすめで」2026-12-05）: 軽い読み（編成の保存など）でも今季の試合の塊を
//    全部読んでいた（1年目の終盤で約10.7MB）。ビュー・球団の索引が今季の試合をなめるため。
//    いまは試合を読まずに番人を置き、なめて作っていた答えは保存の時に作った要約から出す
//    （要約を作るのは `server/seasonDigest.mjs`、番人を置くのは `snapshotParts.mjs` の `assembleLight`）。
// ⚠ 使う側は `seasonDigestOf(season.games)` で要約を引き、**無ければ（試合がそこにある・要約の無い古い保存）
//    今までどおり試合をなめる**。要約で答えられないもの（要約に無い試合 id など）は試合に触れてよい。
//    触れると番人が印を付け、保存側が試合の塊まで読んでやり直す（正しさは変わらない。遅くなるだけ）。
// ⚠ ここは何も import しない（記録の計算と保存の両方から読まれる）。WeakMap の get は番人の罠に触れない
// ============================================================

const digests = new WeakMap();

/** 番人に要約を結び付ける（`assembleLight`） */
export function attachSeasonDigest(guard, digest) {
  if (guard && typeof guard === 'object' && digest && typeof digest === 'object') digests.set(guard, digest);
}

/** 今季の試合が読まれずに番人になっているなら、その要約。試合がそこにあれば null（なめて作る） */
export function seasonDigestOf(games) {
  return games && typeof games === 'object' ? digests.get(games) || null : null;
}
