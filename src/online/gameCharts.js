// ============================================================
// 試合結果の図の元データ（打席ごとの結果のマス目・この試合の打球図）。
//
// ⚠ 先方 Issue #23。どちらも**表示専用**で、試合の記録（`game.plays`）を読むだけ。保存は足さない。
//    行の形は `server/recordedStats.mjs` の `inningPlaysOf`:
//    [打者の番号, 記号, 点, アウト, 塁, 守備位置, 向き, 飛距離, 角度, カウント]
// ⚠ 前からある試合には、`plays` が無い（マス目も出せない）か、打球の記録が無い（打球図を描けない）。
//    その試合では図を描かず「記録がありません」と出す（`hasPlateGrid`・`hasBattedBalls`）。
// ⚠ 打球の点の位置は `placeOf` 1つで決める（試合の図と、のちの選手ごとの図で同じ部品を使い回す）。
// ============================================================
import { PLAY_TEXT } from './gamePlays.js';
import { fenceOf, at } from './look/motionField.js';

const HIT = new Set(['本', '三', '二', '安']);
const WALK = new Set(['四', '死']);
/** マス目に書く1字（塁打は数字、そのほかは記号） */
const CELL_TEXT = { 三: '3', 二: '2' };

/** マスの色の種類: 安打＝`hit`（赤）・四死球＝`walk`（青）・アウト＝`out`（灰）・失策出塁＝`error` */
export const cellTone = (code) => (HIT.has(code) ? 'hit' : WALK.has(code) ? 'walk' : code === '失' ? 'error' : 'out');

/** 半回の鍵を試合の順に並べる（「1t」「1b」「2t」…） */
function halfKeys(plays) {
  return Object.keys(plays || {})
    .map((key) => ({ key, inning: parseInt(key, 10), half: key.slice(-1) }))
    .filter((k) => Number.isFinite(k.inning) && (k.half === 't' || k.half === 'b'))
    .sort((a, b) => a.inning - b.inning || (a.half === 't' ? -1 : 1));
}

/**
 * 打席ごとの結果のマス目。球団ごとに、打者を打順（出た順）に並べ、打席の順にマスを付ける。
 * 打席の外の行（「走」「刺」）はマスにしない。
 * @returns `{ [球団名]: [{ index, name, order, cells: [{ inning, code, text, label, tone, runs }] }] }`
 */
export function plateGrid(game) {
  const result = { [game.away]: new Map(), [game.home]: new Map() };
  // 何人目の打者か（球団ごと）。途中で退いた選手は箱の `battingOrder` が 0 になるので、
  // その人の打順は「初めて打席に立ったのが何人目か」から 1〜9 に直す（代打はその打順の下に並ぶ）。
  const seen = { [game.away]: 0, [game.home]: 0 };
  for (const { key, inning, half } of halfKeys(game.plays)) {
    const team = half === 'b' ? game.home : game.away;
    const players = game.teams?.[team] || [];
    for (const row of game.plays[key] || []) {
      if (!Array.isArray(row) || row[0] == null) continue;
      const [index, code, runs] = row;
      const slot = (seen[team]++ % 9) + 1;
      let entry = result[team].get(index);
      if (!entry) {
        const p = players[index];
        entry = {
          index,
          name: p?.name || '（記録なし）',
          order: p?.battingOrder > 0 ? p.battingOrder : slot,
          first: result[team].size,
          cells: [],
        };
        result[team].set(index, entry);
      }
      entry.cells.push({
        inning,
        code,
        text: CELL_TEXT[code] || code,
        label: PLAY_TEXT[code] || code,
        tone: cellTone(code),
        runs: Number(runs) || 0,
      });
    }
  }
  return Object.fromEntries(
    Object.entries(result).map(([team, map]) => [
      team,
      [...map.values()].sort((a, b) => a.order - b.order || a.first - b.first),
    ]),
  );
}

/** マス目を出せる試合か（打席の記録がある試合） */
export const hasPlateGrid = (game) =>
  Object.values(game?.plays || {}).some((rows) => Array.isArray(rows) && rows.length > 0);

/**
 * この試合の打球（前へ飛んだ打席）。打席の記録の6〜9個目（守備位置・向き・飛距離・角度）がある行だけ。
 * @returns `[{ team, name, code, text, kind, dir, dist, la, inning, half }]`
 *   `kind` … `homer`（本塁打）・`hit`（安打）・`error`（失策で出塁）・`out`（アウト）
 */
export function battedBalls(game) {
  const balls = [];
  for (const { key, inning, half } of halfKeys(game?.plays)) {
    const team = half === 'b' ? game.home : game.away;
    const players = game.teams?.[team] || [];
    for (const row of game.plays[key] || []) {
      if (!Array.isArray(row) || row[0] == null) continue;
      const [index, code, , , , pos, dir, dist, la] = row;
      if (!Number.isInteger(pos) || !Number.isFinite(dir) || !Number.isFinite(dist)) continue;
      balls.push({
        team,
        name: players[index]?.name || '（記録なし）',
        code,
        text: PLAY_TEXT[code] || code,
        kind: code === '本' ? 'homer' : HIT.has(code) ? 'hit' : code === '失' ? 'error' : 'out',
        dir,
        dist,
        la: Number(la) || 0,
        inning,
        half,
      });
    }
  }
  return balls;
}

/** 打球図を描ける試合か（古い試合には打球の記録が無い） */
export const hasBattedBalls = (game) => battedBalls(game).length > 0;

/** 図の外側の距離（メートル）。本塁打はフェンスの外、ここまでに収める */
export const SPRAY_REACH = 135;

/**
 * 打球の点の位置（メートル。本塁が原点・一塁側が +x・外野方向が +y）。
 * 本塁打はフェンスの少し外（飛距離がフェンスより長ければその距離）。ほかはフェンスの内側に収める。
 */
export function placeOf(ball) {
  const fence = fenceOf(ball.dir);
  const dist =
    ball.kind === 'homer'
      ? Math.min(SPRAY_REACH, Math.max(ball.dist, fence + 6))
      : Math.max(0, Math.min(ball.dist, fence - 1));
  return at(ball.dir, dist);
}

/** 球団の絞り込み（`'all'` なら全部）をかけた打球 */
export const ballsOf = (balls, team) => (team === 'all' ? balls : balls.filter((b) => b.team === team));
