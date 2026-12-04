// ============================================================
// 采配の試合: 1球の計算を呼んで、答えを画面の投球ログの形に直す
//
// useManagedGame.jsx の simulatePitch の中身（2026-12-04 に中身は動かさず移した）。
// 1球の計算は自動の試合と同じもの（src/game/pitchEngine.js）を使う。
// ⚠ 以前は采配の試合だけ別の写し（simulateSinglePitch）を持っていて、
//    スタミナの効き方・カウントの補正・守備の値・打者の疲労と方針が
//    自動の試合と食い違っていた（2026-11-24 に自動の側へそろえた）。
//    ここでは人の指示（球種・コース・狙い球・打撃の指示・エンドラン）を渡し、
//    答えを画面の投球ログの形に直すだけにする。
//
// ctx はフックが描画のたびに作る managedCtx（その描画の時点の state の値）。
// ============================================================
import { simulatePitch as simulateEnginePitch, pitchArsenalOf, fieldDefenseOf } from '../pitchEngine.js';
import { swingPowerLabel } from '../swingType.js';
import { createSequence } from '../pitchSequence.js';
import { hitByPitchFatigue } from '../pitchZone.js';
import { runnerOf } from '../baseState.js';
import { staminaOf, setStamina } from '../managedTactics.js';

export function simulateManagedPitch(ctx) {
  const {
    getCurrentBatter, getCurrentPitcher, getCurrentCatcher, getDefenseTeam,
    isTopInning, awayTeam, homeTeam, userTeamName, ballEffects,
    pitchSeqRef, tacticsMemoryRef, setCurrentStamina, bases, count, outs,
    strategy: { pitchTypeIndexRef, pitchAimRef, battingApproachRef, batGuessTypeRef, batGuessZoneRef, forceSwingRef },
  } = ctx;
  const currentBatter = getCurrentBatter();
  const currentPitcher = getCurrentPitcher();
  const currentCatcher = getCurrentCatcher();
  const defenseTeam = getDefenseTeam();
  const offenseTeam = isTopInning ? awayTeam : homeTeam;
  const userIsBatting = offenseTeam.name === userTeamName;
  const userIsPitching = defenseTeam.name === userTeamName;

  // 打席ごとの配球メモリ。打者が変わったらリセットする
  const seqKey = `${currentBatter.id}-${currentBatter.name}`;
  if (pitchSeqRef.current.key !== seqKey) {
    pitchSeqRef.current = { key: seqKey, seq: createSequence() };
  }

  const pitchArsenal = pitchArsenalOf(currentPitcher);
  const typeIndex = pitchTypeIndexRef.current;
  const aimChoice = pitchAimRef.current;
  const approach = battingApproachRef.current;
  const control = {
    // 守っているときだけ人が球種・コースを選べる（'auto' は捕手のリード）
    pitchIndex: userIsPitching && typeIndex !== 'auto' && pitchArsenal.arsenal[typeIndex] ? Number(typeIndex) : null,
    aim: userIsPitching && aimChoice && aimChoice !== 'auto' ? aimChoice : null,
    // 攻めているときだけ人が狙い球と打撃の指示を出せる
    guessType: userIsBatting ? batGuessTypeRef.current : 'auto',
    guessZone: userIsBatting ? batGuessZoneRef.current : 'auto',
    swingMult: userIsBatting ? (approach === 'take' ? 0.55 : approach === 'aggressive' ? 1.3 : 1.0) : null,
    // 「普通」は指示なし（球団の打撃方針 strategy.batting がそのまま効く。自動の試合と同じ）
    approach: userIsBatting && approach !== 'normal' ? approach : null,
    // エンドランは打者を必ず打ちにいかせる
    swingFloor: forceSwingRef.current ? 0.92 : null,
  };
  // 塁は走者の要約（baseState.js）。1球の計算は走者の足を physical.speed で読む
  const pitchBases = bases.map(b => (b ? { physical: { speed: runnerOf(b)?.speed ?? 55 } } : false));

  const { result: r, info } = simulateEnginePitch({
    batterPlayer: currentBatter, pitcherPlayer: currentPitcher, catcherPlayer: currentCatcher,
    defense: fieldDefenseOf(defenseTeam, currentPitcher),
    count: count || { balls: 0, strikes: 0 }, pitcherStamina: staminaOf(tacticsMemoryRef.current, currentPitcher),
    bases: pitchBases, outs, sequence: pitchSeqRef.current.seq,
    offenseStrategy: offenseTeam.strategy, defenseStrategy: defenseTeam.strategy,
    pitchArsenal, control,
  });
  // スタミナを1減らす（自動の試合と同じく、投げた後に減る。投手ごとに持つ）
  {
    const left = Math.max(0, staminaOf(tacticsMemoryRef.current, currentPitcher) - 1);
    setStamina(tacticsMemoryRef.current, currentPitcher, left);
    setCurrentStamina(left);
  }

  const pitchType = info.pitch?.type || 'straight';
  const velocity = Math.round(info.velocity || 0);
  // 投球位置（試合画面のコース表示用）。セル内のどこに来たかは描画時に
  // 揺らすのではなく**ここで一度だけ決める**。再レンダリングのたびに点が動くため
  const loc = info.loc || {};
  const pitchLoc = {
    col: loc.col, row: loc.row, inZone: loc.inZone, quality: loc.quality,
    // 表示のマーカー形状は球種で決まるので、生のキーを持たせる
    type: pitchType,
    jx: Math.random(), jy: Math.random(),
  };
  if (info.swung) pitchLoc.swing = swingPowerLabel(info.swingPower);
  const contact = info.contact || {};
  const strikes = (count || {}).strikes || 0;
  const description = (() => {
    switch (r.type) {
      case 'ball': return 'ボール';
      case 'called_strike': return '見逃しストライク';
      case 'swinging_strike':
        if (!loc.inZone) return '空振り（ボール球）';
        return info.timingWindow != null
          ? `空振り（窓${info.timingWindow.toFixed(1)}ms/誤差${info.timingError.toFixed(1)}ms）` : '空振り';
      case 'foul': return 'ファウル';
      case 'double_play': return `${contact.description || 'ゴロ'}（併殺打）`;
      default: return contact.description || '';
    }
  })();
  // 死球は疲労が大きく溜まる。隠れたコストにしないよう投球ログにも出す
  const hbpFatigue = r.type === 'hit_by_pitch'
    ? hitByPitchFatigue(r.velocity, currentBatter.physical?.bodyStamina ?? 50) : undefined;
  return {
    ...r,
    // 2ストライクからのファウルはカウントが進まない（投球の処理が type で分ける）
    type: r.type === 'foul' && strikes >= 2 ? 'foul_2strike' : r.type,
    description: r.type === 'hit_by_pitch' ? `死球（疲労+${hbpFatigue}）` : description,
    hbpFatigue,
    hit: ['single', 'double', 'triple', 'homerun'].includes(r.type),
    pitchType: ballEffects[pitchType]?.name || 'ストレート',
    velocity, pitchLoc,
    isBallZone: loc.inZone === false && !!info.contact,
    exitVelocity: contact.exitVelocity, launchAngle: contact.launchAngle,
    distance: contact.distance, meetQuality: contact.meetQuality,
    timingWindow: info.timingWindow, timingError: info.timingError,
  };
}
