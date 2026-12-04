// 安打での走者の進め方（自動の試合）。塁と守備だけを見る、試合の状態に触らない関数
import { tryExtraAdvance } from '../baserunning.js';

// 走者進塁処理（外野手の肩で進塁を抑制）
// bases配列にはプレイヤーオブジェクト or false が格納される
// hitType に応じて走者を進める。
// 自責点判定のため、失策で出塁した走者には _reachedOnError を立てておき（塁の移動に追随する）、
// 生還した非自責走者の数を unearnedRunsScored として返す。
// extraAdvance: 悪送球・中継ミスで既存の走者が余分に1つ進むケース
// fieldingPosition: 打球を処理した野手（捕殺の記録先）
// 戻り値の outsMade / assistBy は呼び出し側でアウト加算・捕殺記録に使う
export const advanceRunners = (hitType, bases, defense, batter, extraAdvance = false, fieldingPosition = null, currentOuts = 0) => {
  const newBases = [false, false, false];
  let runsScored = 0;
  let unearnedRunsScored = 0;
  let outsMade = 0;
  let assistBy = null;
  // 生還した走者（失点を走者を出した投手に付けるため。打者は本塁打のときだけ）
  const scored = [];
  const isUnearnedRunner = (r) => !!(r && r._reachedOnError);

  if (hitType === 'homerun') {
    runsScored = 1 + bases.filter(b => b).length;
    unearnedRunsScored = bases.reduce((n, b) => n + (isUnearnedRunner(b) ? 1 : 0), 0)
      + (isUnearnedRunner(batter) ? 1 : 0);
    return { bases: [false, false, false], runsScored, unearnedRunsScored, outsMade: 0, assistBy: null, scored: [...bases.filter(b => b), batter] };
  }

  const advancement = hitType === 'single' ? 1 : hitType === 'double' ? 2 : 3;

  // 外野手の平均肩力（進塁抑制に使用）
  const ofArms = ['left', 'center', 'right'].map(p => defense?.[p]?.arm || 60);
  const avgArm = ofArms.reduce((a, b) => a + b, 0) / 3;

  for (let i = 2; i >= 0; i--) {
    if (bases[i]) {
      let newBase = i + advancement;

      // 肩による進塁抑制: シングルで1塁走者が3塁を狙う、2塁走者がホームを狙う等
      // 強肩の場合、余分な進塁（1塁→3塁、2塁→本塁on single）をブロック
      // 積極進塁（単打で1塁→3塁 / 2塁→本塁）の駆け引き。
      // 足が速い走者ほど狙い、外野の肩が強いほど自重する。狙って失敗すれば捕殺で刺される。
      const runner = bases[i];
      const runnerSpeed = (runner && typeof runner === 'object' && runner.physical?.speed) || 55;
      // 積極進塁（単打で 2塁→本塁 / 1塁→3塁、二塁打で 1塁→本塁）。詳細は baserunning.js 参照
      // ⚠ 先を走る走者がその先の塁に止まっていたら、狙いもしない（以前は狙って刺されることがあり、
      //    セーフでも進めないのにアウトだけ増えていた。2026-11-24 監査）
      const blockedAhead = newBase + 1 < 3 && !!newBases[newBase + 1];
      if (!extraAdvance && outsMade === 0 && !blockedAhead) {
        const thrower = fieldingPosition ? (defense?.[fieldingPosition] || null) : null;
        const cutoff = defense?.short || defense?.second || { defense: 60 };
        const { attempt, thrownOut } = tryExtraAdvance({
          hitType, fromBase: i, runnerSpeed, avgArm, currentOuts,
          throwerArm: thrower?.arm ?? null, cutoffDefense: cutoff.defense || 60,
        });
        if (attempt && thrownOut) {
          outsMade++;
          assistBy = fieldingPosition || null;
          continue; // 刺された → 進塁も得点もしない
        }
        // 賭けに勝って余分に進塁（先の塁が空いているのは上で確かめた）
        if (attempt) newBase++;
      }
      // 悪送球・中継ミス: 送球が乱れているので走者が余分に1つ進む
      if (extraAdvance) newBase++;

      if (newBase >= 3) {
        runsScored++;
        scored.push(bases[i]);
        if (isUnearnedRunner(bases[i])) unearnedRunsScored++;
      } else {
        newBases[newBase] = bases[i]; // プレイヤー参照を維持（_reachedOnError も追随）
      }
    }
  }

  // 打者自身を塁に配置（三塁打は三塁に残る。本塁打は上で先に返している。
  // 以前は `advancement < 3` で分けていたので、三塁打の打者が必ず生還していた）
  newBases[advancement - 1] = batter || true;

  return { bases: newBases, runsScored, unearnedRunsScored, outsMade, assistBy, scored };
};

