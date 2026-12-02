// ============================================================
// 大学のベンチ登録（25人。投手10人・野手15人）の自動選択。
//
// ⚠ 監査 2026-11-30: 同じ仕事が2つあった（編成の「自動で選ぶ」= `RosterScreen.jsx` の `autoSelectActive` と、
//    大学モードを始めたときの `universityInit.js` の `initializeActiveRoster`）。点の付け方が違い
//    （変化球の数を数えるか・守備と走力の重み）、始めた直後と「自動で選ぶ」を押した後で顔ぶれが変わりえた。
//    ここ1か所にする（点は「自動で選ぶ」の方に合わせた。能力順の並べ替えも同じ点を使う）。
// ============================================================

export const ACTIVE_LIMIT = 25;

// 選手のスコア（ロスター自動選択用）
export const playerScore = (p) => {
  if (p.position === 'pitcher') {
    return (p.pitching?.velocity || 0) * 0.4 +
           (p.pitching?.control || 0) * 0.35 +
           (p.pitching?.stamina || 0) * 0.2 +
           (p.pitching?.arsenal?.length || 0) * 5;
  }
  return (p.batting?.meet || 0) * 0.4 +
         (p.batting?.power || 0) * 0.25 +
         (p.batting?.eye || 0) * 0.15 +
         (p.fielding?.defense || 0) * 0.15 +
         (p.physical?.speed || 0) * 0.05;
};

// 必須確保ポジション（各1名以上）
const REQUIRED_POSITIONS = ['catcher', 'short', 'second', 'third', 'first', 'left', 'center', 'right'];

// ポジションバランスを考慮した自動選択（投手40% / 野手60%、必須ポジション保証）
export const autoSelectActive = (players) => {
  players.forEach(p => { p.isActive = false; });
  const pitchers = [...players.filter(p => p.position === 'pitcher')]
    .sort((a, b) => playerScore(b) - playerScore(a));
  const fielders = [...players.filter(p => p.position !== 'pitcher')]
    .sort((a, b) => playerScore(b) - playerScore(a));
  const pitcherSlots = Math.round(ACTIVE_LIMIT * 0.4);  // 10
  const fielderSlots = ACTIVE_LIMIT - pitcherSlots;      // 15

  const activated = new Set();
  for (const pos of REQUIRED_POSITIONS) {
    if (activated.size >= fielderSlots) break;
    const best = fielders.find(p => p.position === pos && !activated.has(p.id));
    if (best) { best.isActive = true; activated.add(best.id); }
  }
  for (const p of fielders) {
    if (activated.size >= fielderSlots) break;
    if (!activated.has(p.id)) { p.isActive = true; activated.add(p.id); }
  }
  pitchers.slice(0, pitcherSlots).forEach(p => { p.isActive = true; });
};
