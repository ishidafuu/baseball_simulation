// ============================================================
// 采配の試合: 安打の走者の進塁と、守備成績の記録
//
// useManagedGame.jsx の advanceRunners・recordFielding の中身（2026-12-04 に中身は動かさず移した）。
// ctx はフックが描画のたびに作る managedCtx（その描画の時点の state の値）。
// ============================================================
import { tryExtraAdvance } from '../baserunning.js';
import { runnerOf, isUnearnedRunner } from '../baseState.js';

// 守備成績（守備機会＝刺殺+補殺 / 失策）を記録する。
// ⚠ **采配モードには従来これが一切なかった**。自動シミュ（スキップ）だけが
//    記録しており、自分で采配した試合の守備成績が誰にも付かなかった。
export function recordFielding(ctx, position, { chance = 0, error = 0, assist = 0 } = {}) {
  const { isTopInning, setHomeTeam, setAwayTeam } = ctx;
  if (!position) return;
  const defenseTeamType = isTopInning ? 'home' : 'away';
  const setTeam = defenseTeamType === 'home' ? setHomeTeam : setAwayTeam;
  // 守っている選手だけに付ける。投手は打順で見ない（DH制では打順が無い）。DH は守らないので除く
  // （DH は登録の守備位置のままなので、除かないと同じ位置の野手と二重に付いていた）
  const fields = (p) => (position === 'pitcher'
    ? p.isStarter && p.position === 'pitcher'
    : p.position === position && p.battingOrder > 0 && !p._isDH);
  setTeam(prev => ({
    ...prev,
    players: prev.players.map(p => {
      if (!fields(p)) return p;
      const g = p.gameStats || {};
      return { ...p, gameStats: {
        ...g,
        fieldingChances: (g.fieldingChances || 0) + chance + error,
        fieldErrors: (g.fieldErrors || 0) + error,
        assists: (g.assists || 0) + assist,
      } };
    }),
  }));
}

// 安打の走者を進める。塁は描画の時点の bases から作り、新しい塁・得点・刺したアウトを返す（state は変えない）
export function advanceRunners(ctx, hitType, fieldingPosition = null, isError = false, extraAdvance = false) {
  const { bases, outs, isTopInning, awayTeam, homeTeam, getDefenseTeam, batterAsRunner } = ctx;
  const newBases = [false, false, false];
  let runsScored = 0;
  let unearnedScored = 0;   // 生還した走者のうち失策で出塁していた数（自責点の判定）

  if (hitType === 'homerun') {
    runsScored = 1 + bases.filter(b => b).length;
    unearnedScored = bases.reduce((n, b) => n + (isUnearnedRunner(b) ? 1 : 0), 0) + (isError ? 1 : 0);
    // setBases([false, false, false]); ← 削除
    return { bases: [false, false, false], runsScored, unearnedScored };
  }

  const advancement = hitType === 'single' ? 1 : hitType === 'double' ? 2 : 3;

  // 積極進塁の判定に使う守備値。走者の足は塁に置いた走者本人のもの
  // （識別できない旧形式の `true` だけ攻撃側の平均で近似する）
  const defTeam = getDefenseTeam();
  const def = {};
  defTeam.players.forEach(p => { if (p.battingOrder >= 1) def[p.position] = p; });
  const ofArms = ['left', 'center', 'right'].map(p => def?.[p]?.physical?.arm ?? 60);
  const avgArm = ofArms.reduce((a, b) => a + b, 0) / 3;
  const offense = isTopInning ? awayTeam : homeTeam;
  const starters = offense.players.filter(p => p.battingOrder > 0 && p.battingOrder <= 9);
  const avgSpeed = starters.length
    ? starters.reduce((sum, p) => sum + (p.physical?.speed ?? 55), 0) / starters.length : 55;
  let outsFromThrow = 0;

  for (let i = 2; i >= 0; i--) {
    if (bases[i]) {
      let newBase = i + advancement;
      // 積極進塁（単打で 2塁→本塁 / 1塁→3塁、二塁打で 1塁→本塁）。
      // 自動シミュレーションと同じ判定を共有する（baserunning.js）。
      if (extraAdvance) {
        // 中継ミス: 送球が乱れているので走者が余分に1つ進む（自動試合と同じ）
        newBase++;
      } else if (outsFromThrow === 0 && !(newBase + 1 < 3 && newBases[newBase + 1])) {
        // ⚠ 先を走る走者がその先の塁に止まっていたら狙わない（自動試合と同じ。以前は狙って
        //    刺されることがあった）
        // 打球を処理した野手の肩で判定する（自動シミュと同じ）。
        // avgArm だけだと「強肩の外野手を置く」意味が出ない
        const thrower = fieldingPosition ? def?.[fieldingPosition] : null;
        const { attempt, thrownOut } = tryExtraAdvance({
          hitType, fromBase: i, runnerSpeed: runnerOf(bases[i])?.speed ?? avgSpeed, avgArm,
          throwerArm: thrower?.physical?.arm ?? null,
          currentOuts: outs, cutoffDefense: def?.short?.fielding?.defense ?? 60,
        });
        if (attempt && thrownOut) {
          outsFromThrow++;
          recordFielding(ctx, fieldingPosition, { chance: 1, assist: 1 });   // 捕殺
          continue;
        }
        if (attempt) newBase++;
      }
      if (newBase >= 3) {
        runsScored++;
        if (isUnearnedRunner(bases[i])) unearnedScored++;
      } else {
        newBases[newBase] = bases[i];
      }
    }
  }

  // 打者自身を塁に置く（三塁打は三塁に残る。本塁打は別の道で処理する。
  // 以前は `advancement < 3` で分けていたので、三塁打の打者が必ず生還していた）
  newBases[advancement - 1] = batterAsRunner(isError);

  // setBases(newBases); ← 削除
  return { bases: newBases, runsScored, unearnedScored, outsMade: outsFromThrow };
}
