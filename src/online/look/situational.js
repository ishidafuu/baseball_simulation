// ============================================================
// 「動きで見る」の状況の数字（先方 Issue #17 の3段目、要望の8）。
//   - 得点圏打率（今季。その打席の前まで）
//   - この投手との対戦（今季。その打席の前まで）
//
// ⚠ **記録は足さない**。試合を開いたとき、サーバーがその年の前の試合の `plays` をさかのぼって数え
//    （`situationalBefore`。`projectGameInfo` が試合に `situational` として添える）、画面がこの試合の
//    その打席までの分を足す（`situationalAt`）。保存の形は変わらない（版も上げない）。
// ⚠ 数えるのは、この試合の2球団が出た試合だけ（トレードで来た選手の、前の球団での打席は入らない）。
//    打席の記録（`plays`）の無い古い試合・塁の記録の無い行は数えない。
// ⚠ 打数の数え方は情報欄（`liveBoard.js`）と同じ（四球・死球・犠打・犠飛は打数にしない）。
// ⚠ Web だけ（「動きで見る」はアプリに写していない）。
// ============================================================
import { liveScenes } from './playByPlay.js';

const HIT_CODES = new Set(['安', '二', '三', '本']);
const NOT_AT_BAT = new Set(['四', '死', '犠']);

/** 打席の結果を `{ ab, h }` に（走塁だけの行・打者の無い行は null） */
export function plateOf(scene) {
  if (!scene?.batter || scene.code === '走' || scene.code === '刺') return null;
  const sacFly = scene.code === '凡' && scene.runs > 0 && !!scene.batted && scene.batted.la >= 25;
  return {
    ab: NOT_AT_BAT.has(scene.code) || sacFly ? 0 : 1,
    h: HIT_CODES.has(scene.code) ? 1 : 0,
  };
}

/** 打席の前の塁（同じ半回をさかのぼって最後に分かる塁。分からなければ null） */
function basesBefore(scenes, i) {
  const s = scenes[i];
  for (let k = i - 1; k >= 0; k--) {
    const prev = scenes[k];
    if (prev.inning !== s.inning || prev.half !== s.half) return 0;
    if (prev.basesAfter != null) return prev.basesAfter;
  }
  return 0;
}

/** 打者・投手の鍵（記録の鍵。無い試合は球団と名前） */
export const batterKeyOf = (scene) => (scene.batter ? scene.batter.key || `${scene.team}:${scene.batter.name}` : null);
export const pitcherKeyOf = (scene) => {
  if (!scene.pitcher) return null;
  return scene.pitcher.key || `投手:${scene.pitcher.name}`;
};

const add = (map, key, p) => {
  const v = (map[key] ||= [0, 0, 0]);
  v[0] += p.h;
  v[1] += p.ab;
  v[2] += 1;
};

/** 1試合の打席を数えて `risp`・`vs` に足す。`want` に無い打者・組は数えない */
function countGame(game, into, want) {
  const scenes = liveScenes(game);
  scenes.forEach((s, i) => {
    const p = plateOf(s);
    if (!p) return;
    const b = batterKeyOf(s);
    if (!want.batters.has(b)) return;
    // 得点圏: 打席の前に二塁か三塁に走者（塁の記録の無い行は数えない）
    const prev = scenes[i - 1];
    const known = i === 0 || prev.inning !== s.inning || prev.half !== s.half || prev.basesAfter != null;
    if (known && basesBefore(scenes, i) & 6) add(into.risp, b, p);
    const pk = pitcherKeyOf(s);
    const pair = pk && `${b}|${pk}`;
    if (pair && want.pairs.has(pair)) add(into.vs, pair, p);
  });
}

/** 日付の並び（同じ日は試合の番号） */
const orderOf = (g) => {
  const d = g?.date || {};
  return [(d.year || 0) * 10000 + (d.month || 0) * 100 + (d.day || 0), Number(g?.gameId) || 0];
};
const earlier = (a, b) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);

/**
 * その試合の前までの、今季の得点圏打率と対戦成績（この試合に出た打者・この試合であった組だけ）。
 * @param games その年の試合（`records.seasons[year].games`）
 * @param game 開いた試合
 * @returns `{ risp: { 打者の鍵: [安打, 打数, 打席] }, vs: { '打者の鍵|投手の鍵': [安打, 打数, 打席] } }`。
 *   打席の記録の無い試合は null
 */
export function situationalBefore(games, game) {
  if (!game?.plays || !Object.keys(game.plays).length) return null;
  const scenes = liveScenes(game);
  const want = { batters: new Set(), pairs: new Set() };
  for (const s of scenes) {
    if (!plateOf(s)) continue;
    const b = batterKeyOf(s);
    want.batters.add(b);
    const pk = pitcherKeyOf(s);
    if (pk) want.pairs.add(`${b}|${pk}`);
  }
  const out = { risp: {}, vs: {} };
  const at = orderOf(game);
  const teams = new Set([game.home, game.away]);
  for (const g of Object.values(games || {})) {
    if (!g?.plays || g === game || String(g.gameId) === String(game.gameId)) continue;
    if (!teams.has(g.home) && !teams.has(g.away)) continue;
    if (!earlier(orderOf(g), at)) continue;
    countGame(g, out, want);
  }
  return out;
}

/**
 * その打席の前の、今季の得点圏打率と対戦成績（試合の前まで＋この試合のその打席まで）。
 * @param base `situationalBefore` の結果（無ければこの試合の分だけ）
 * @returns `{ risp: [安打, 打数] | null（得点圏でないとき）, vs: [安打, 打数] }` か null（打者の無い行）
 */
export function situationalAt(base, scenes, i) {
  const s = scenes[i];
  if (!plateOf(s)) return null;
  const b = batterKeyOf(s);
  const pk = pitcherKeyOf(s);
  const pair = pk && `${b}|${pk}`;
  const risp = [...(base?.risp?.[b] || [0, 0, 0])];
  const vs = [...((pair && base?.vs?.[pair]) || [0, 0, 0])];
  for (let k = 0; k < i; k++) {
    const t = scenes[k];
    const p = plateOf(t);
    if (!p || batterKeyOf(t) !== b) continue;
    if (basesBefore(scenes, k) & 6) {
      risp[0] += p.h;
      risp[1] += p.ab;
      risp[2] += 1;
    }
    if (pair && pitcherKeyOf(t) === pk) {
      vs[0] += p.h;
      vs[1] += p.ab;
      vs[2] += 1;
    }
  }
  return { risp: basesBefore(scenes, i) & 6 ? risp : null, vs };
}

const avg = (h, ab) => (ab > 0 ? (h / ab).toFixed(3).replace(/^0/, '') : '-');

/** 「得点圏 .350（20打数7安打）」。得点圏でない・打数が無いときは '' */
export const rispText = (risp) => (risp && risp[1] > 0 ? `得点圏 ${avg(risp[0], risp[1])}（${risp[1]}打数${risp[0]}安打）` : '');

/** 「対 佐藤 5打数2安打」。初めての対戦は「対 佐藤 今季初対戦」、打数の無い対戦は「対 佐藤 2打席（四死球など）」 */
export const vsText = (name, vs) => {
  if (!vs || !name) return '';
  if (vs[1] > 0) return `対 ${name} ${vs[1]}打数${vs[0]}安打`;
  return vs[2] > 0 ? `対 ${name} ${vs[2]}打席 打数なし` : `対 ${name} 今季初対戦`;
};
