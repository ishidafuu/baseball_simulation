// 日程画面で試合の表示に使う小さな関数（予告先発・勝敗投手）。
// DateProgressScreen.jsx から切り出した。どれも TEAMS_DATA と試合結果を読むだけ。
import { TEAMS_DATA } from '../../teams-data.js';
import { decisionsFromResult } from '../../game/pitcherDecisions.js';

export const getStartingPitcher = (teamName) => {
  const team = TEAMS_DATA[teamName];
  if (!team) return null;
  const rotation = team.pitchingRotation;
  const starters = rotation?.starters || [];
  // autoSimulation と同じロジック: currentStarterIndex で直接引く
  if (starters.length > 0) {
    const index = (rotation.currentStarterIndex || 0) % starters.length;
    const exact = team.players.find(p => p.id === starters[index] && p.isActive !== false);
    if (exact) return exact;
    // ゾンビIDや非アクティブの場合は次の有効な先発を返す
    for (let i = 1; i < starters.length; i++) {
      const candidate = team.players.find(p => p.id === starters[(index + i) % starters.length] && p.isActive !== false);
      if (candidate) return candidate;
    }
  }
  // フォールバック: pitcherRoles からスターターロールの投手を探す
  const starterRoles = new Set(['ace', 'complete', 'short', 'quality', 'opener']);
  const pitcherRoles = rotation?.pitcherRoles || {};
  const starterIds = Object.entries(pitcherRoles)
    .filter(([, role]) => starterRoles.has(role))
    .map(([id]) => { const n = Number(id); return isNaN(n) ? id : n; });
  if (starterIds.length > 0) {
    const found = team.players.filter(p => p.isActive !== false && starterIds.includes(p.id) && p.pitching);
    if (found.length > 0) return found.sort((a, b) => (b.pitching?.stamina || 0) - (a.pitching?.stamina || 0))[0];
  }
  // 最終フォールバック: 投手スタミナ最高の選手
  const pitchers = team.players.filter(p => p.isActive !== false && p.pitching && p.position === 'pitcher');
  if (pitchers.length > 0) return pitchers.sort((a, b) => (b.pitching?.stamina || 0) - (a.pitching?.stamina || 0))[0];
  return null;
};

// ⚠ 勝敗・セーブ・ホールドの判定と記録は `autoSimulateGame` の中（pitcherDecisions.js）。
//    以前はここに独自の判定があり、この画面を通る試合にしか勝敗が付かなかった
//    （社会人モードの大会・背景のリーグ戦は全員0勝0敗）。表示に使うのは結果の `decisions`
export const determinePitcherDecisions = (gameResult) => gameResult?.decisions || decisionsFromResult(gameResult);
