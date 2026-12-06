// ============================================================
// 重い球（生まれつきの低回転の直球）。
//
// ⚠ いしだ 2026-12-05「回転が悪いのは逆に打ちにくいのでは」「スピンは練習で増やせる一方、
//    スピンの低い球は作ることができない。ある意味才能」「20以下に付けるのがいい」。
//    回転（`spinRate`）は練習で伸ばせて、高いほど空振りが取れる（`simulation-logic.js`）。
//    これとは別に、**生まれたときの回転が `HEAVY_BALL_SPIN_MAX` 以下の投手**に「重い球」の印を付ける。
//    印は才能なので、あとで回転を伸ばしても消えない（`pitching.heavyBall`）。
// ⚠ 効き目は打たれたときだけ（`simulation-logic.js` の `calculateBattedBallPhysics`）:
//    直球系（直球・ツーシーム・カッター）の打球の初速を下げ、角度を下げる＝芯を外したゴロ。空振りは増えない。
// ⚠ 付けるのは選手を作るとき（`playerFactory.js`・`universityPool.js`）と、前からいる選手は
//    保存の移行の段（オンライン `leagueMigration.js`・一人用 `saveMigration.js`）だけ。
// ============================================================

/** この回転以下で生まれた投手が「重い球」 */
export const HEAVY_BALL_SPIN_MAX = 20;

/** 重い球が効く球種（直球系） */
export const HEAVY_BALL_TYPES = new Set(['straight', 'twoSeam', 'cutter']);

/** 投げる人か（投手か二刀流） */
const throwsForTeam = (p) => p?.position === 'pitcher' || !!p?.isTwoWay;

/**
 * 回転が `HEAVY_BALL_SPIN_MAX` 以下の投手に印を付ける（何度当てても同じ。印は外さない）。
 * @returns 付けたら true
 */
export function markHeavyBall(p) {
  if (!throwsForTeam(p) || !p.pitching || p.pitching.heavyBall) return false;
  const spin = p.pitching.spinRate;
  if (!Number.isFinite(spin) || spin > HEAVY_BALL_SPIN_MAX) return false;
  p.pitching.heavyBall = true;
  return true;
}
