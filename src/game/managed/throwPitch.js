// ============================================================
// 采配の試合: 1球を投げる（投球シミュレーション本体）
//
// useManagedGame.jsx の throwPitch の中身（2026-12-04 に中身は動かさず、場面ごとのファイルへ分けた）:
//   1球の計算を呼ぶ        simulatePitch.js（pitchEngine.js へ人の指示を渡す）
//   結果を局面に反映する    pitchResult.js（ボール・死球・ストライク・併殺・ファウル・安打・アウト）
//                          runners.js（安打の進塁・守備の記録）
//   打席の途中の走者の動き  wildPitchSteal.js（暴投・盗塁）
//   3アウト・サヨナラ      pitchInningEnd.js
// 局面（カウント・アウト・塁・得点・打席が終わったか）は play に写して回し、最後にまとめて state へ入れる。
//
// ctx はフックが**描画のたびに**作る managedCtx。state の値はその描画の時点のもの
// （前の内側の関数が閉じ込めていた値と同じ。ref に入れて持ち越さないこと）。
// ============================================================
import { spinAdjustedArsenal } from '../../simulation-logic.js';
import { fieldDefenseOf } from '../pitchEngine.js';
import { getDeception, deceptionAxis } from '../deception.js';
import { asFlags } from '../baseState.js';
import { activeArsenal } from '../arsenal.js';
import { CONDITION_LEVELS, conditionBattingMod, CONDITION_PITCHING_MODIFIER } from '../condition.js';
import { noteAtBatEnd } from '../managedTactics.js';
import { simulateManagedPitch } from './simulatePitch.js';
import { applyPitchResult } from './pitchResult.js';
import { rollWildPitch, rollSteals } from './wildPitchSteal.js';
import { endHalfInningAfterPitch, checkWalkOffAfterPitch } from './pitchInningEnd.js';

export function executeThrowPitch(ctx) {
  const {
    count, outs, bases, score, inning, isTopInning, strategy,
    applyCpuTactics, getCurrentBatter, getCurrentPitcher, getDefenseTeam,
    updatePitcherStats, advanceBatter, pitchSeqRef, tacticsMemoryRef, outOccurredRef,
    setGameLog, setLastResult, setCount, setOuts, setBases, setScore,
  } = ctx;
  // ガード: countがundefinedの場合は早期リターン
  if (!count || count.balls === undefined) {
    console.warn('count is not ready');
    return;
  }

  // 采配フラグを 1 球分だけ有効。値は先にスナップショット、消費（= false に戻す）は
  // simulatePitch() 呼び出し後 (strategy.consumeOneShot()) に行う。
  // 理由: simulatePitch は forceSwingRef.current を直接参照するので、
  //       呼び出し時点ではまだ true のまま残っていないといけない。
  const strat = strategy.snapshot();
  const doForceSteal = strat.forceSteal;
  const doIntentionalWalk = strat.intentionalWalk;

  // CPU の采配（打席の頭の代打・継投、半イニングの後の継投・守備固め）。
  // 交代したらこの球は投げない（次の球は交代した後の選手で投げる）
  if (count.balls === 0 && count.strikes === 0 && applyCpuTactics()) return;

  // 現在の選手データを取得（チーム対応）
  const currentBatter = getCurrentBatter();
  const currentPitcher = getCurrentPitcher();
  const defenseTeam = getDefenseTeam();

  // コンディション補正
  const bCondMod = conditionBattingMod(currentBatter.condition);
  const pCondMod = CONDITION_PITCHING_MODIFIER[currentPitcher.condition ?? CONDITION_LEVELS.NORMAL] || 0;

  // ローカル変数として展開
  const batter = {
    name: currentBatter.name,
    meet: currentBatter.batting.meet + bCondMod.meet,
    power: currentBatter.batting.power + bCondMod.power,
    eye: currentBatter.batting.eye,
    speed: currentBatter.physical.speed,
    steal: currentBatter.batting.steal,
    bunt: currentBatter.batting?.bunt || 30,
    bats: currentBatter.batting.bats
  };

  const pitcher = {
    name: currentPitcher.name,
    velocity: currentPitcher.pitching.velocity,
    control: currentPitcher.pitching.control + pCondMod,
    stamina: currentPitcher.pitching.stamina,
    throws: currentPitcher.physical.throws,
    // 封印した球は投げない（arsenal.js）。回転数を変化量へ織り込む
    // （ここで一度だけ。simulation-logic.js の getEffectiveBreakLevel 参照）
    pitches: spinAdjustedArsenal(activeArsenal(currentPitcher.pitching.arsenal),
      currentPitcher.pitching.spinRate ?? 50),
    form: currentPitcher.pitching.form,
    spinRate: currentPitcher.pitching.spinRate ?? 50,
    // 球の出どころの見づらさ（deception.js）。-1=丸見え 〜 +1=見えない
    deception: deceptionAxis(getDeception(currentPitcher))
  };

  // 守備データ（自動の試合と同じ作り。出場中の野手とマウンドの投手だけ）
  const defense = fieldDefenseOf(defenseTeam, currentPitcher);

  let result = simulateManagedPitch(ctx);
  // simulatePitch が読み終わったので采配のワンショットフラグを消費
  strategy.consumeOneShot();
  // 采配: 敬遠指示があればこの1球で四球にする（ボール扱い）
  if (doIntentionalWalk) {
    result = { type: 'ball', description: '敬遠', pitchType: '—', velocity: 0 };
  }
  // 【守備シフトは廃止】打球方向モデル（段階5）を作った後も、シフトは
  // 「単打の35%をアウトに書き換える」後付け処理のままで整合していなかった。
  // 守備は全て基本配置とする。

  // 投手成績の更新

  // 投手個別の投球数を更新
  {
    const currentPitcherPlayer = getCurrentPitcher();
    const defenseTeamType = isTopInning ? 'home' : 'away';
    updatePitcherStats(currentPitcherPlayer.id, defenseTeamType, {
      pitches: 1
    });
  }

  setGameLog(prev => {
    const updated = [...prev, {
      inning,
      isTop: isTopInning,
      count: { ...count },
      result: result.description,
      pitchType: result.pitchType,
      velocity: result.velocity,
      // コース表示用。paKey は打席の識別子（打者が変わったら描き直す）
      pitchLoc: result.pitchLoc,
      resultType: result.type,
      paKey: pitchSeqRef.current.key,
      // 打球物理データ（インプレー時のみ）
      exitVelocity: result.exitVelocity,
      launchAngle: result.launchAngle,
      distance: result.distance,
      meetQuality: result.meetQuality,
      bases: asFlags(bases),
      outs
    }];
    // 最新50球のみ保持（パフォーマンス最適化）
    return updated.length > 50 ? updated.slice(-50) : updated;
  });
  setLastResult(result);

  // 投球の後の局面（前の newCount / newOuts / newBases / newScore / atBatOver）
  const play = {
    count: { ...count },
    outs,
    bases: [...bases],
    score: { ...score },
    atBatOver: false,
  };

  applyPitchResult(ctx, play, result, { doIntentionalWalk, batter });

  // ワイルドピッチ/パスボール判定
  rollWildPitch(ctx, play, { result, batter, pitcher, defense });

  // 盗塁判定
  rollSteals(ctx, play, { result, batter, pitcher, defense, doForceSteal });

  // 3アウト（回の得点・試合終了・攻守交代）
  endHalfInningAfterPitch(ctx, play);

  // サヨナラ勝ち判定（9回裏以降、ホームが得点してリードした瞬間）
  checkWalkOffAfterPitch(ctx, play);

  if (play.atBatOver) {
    play.count = { balls: 0, strikes: 0 };
    // 次の打者に進む
    advanceBatter();
    // 先発のダメージ・救援の対戦打者数（CPU の継投の判断に使う。自動の試合と同じ帳簿）
    noteAtBatEnd(tacticsMemoryRef.current, {
      defenseSide: isTopInning ? 'home' : 'away', pitcherId: getCurrentPitcher()?.id,
      kind: result.type === 'ball' || result.type === 'hit_by_pitch' ? 'walk' : result.type,
      runs: isTopInning ? play.score.away - score.away : play.score.home - score.home,
    });
  }

  // アウトが増えた場合フラグを立てる（1アウトモード用）
  if (play.outs > outs || (play.outs === 0 && outs > 0)) {
    outOccurredRef.current = true;
  }

  setCount(play.count);
  setOuts(play.outs);
  setBases(play.bases);
  setScore(play.score);
}
