// ============================================================
// 采配の試合: 1球の結果（ボール・死球・ストライク・併殺・ファウル・安打・アウト）を反映する
//
// useManagedGame.jsx の throwPitch の `switch (result.type)` の中身（2026-12-04 に中身は動かさず移した）。
// play は投球の後の局面 { count, outs, bases, score, atBatOver }（throwPitch.js が作る写し）で、
// ここで直接書き換える。state（カウント・アウト・塁・得点）へ入れるのは throwPitch.js の最後。
// 選手の成績・守備の記録・ログはここで setState する（呼ぶ順番は前と同じ）。
//
// ctx はフックが描画のたびに作る managedCtx（その描画の時点の state の値）。
// ============================================================
import { POSITION_NAMES } from '../../utils/constants.js';
import { resolveGroundOutAdvance } from '../baserunning.js';
import { runnerOf, forceAdvance, unearnedAt } from '../baseState.js';
import { advanceRunners, recordFielding } from './runners.js';

/**
 * 1球の結果を play に反映する。
 * @param {object} ctx managedCtx
 * @param {object} play 投球の後の局面（書き換える）
 * @param {object} result simulateManagedPitch の答え（敬遠なら差し替えたもの）
 * @param {{ doIntentionalWalk: boolean, batter: object }} opts batter は throwPitch.js が作った打者の要約（足の速さ）
 */
export function applyPitchResult(ctx, play, result, { doIntentionalWalk, batter }) {
  switch (result.type) {
    case 'ball':
      applyBall(ctx, play, doIntentionalWalk);
      break;
    case 'hit_by_pitch':
      applyHitByPitch(ctx, play, result);
      break;
    case 'called_strike':
    case 'swinging_strike':
      applyStrike(ctx, play);
      break;
    case 'double_play':
      applyDoublePlay(ctx, play);
      break;
    case 'foul':
      play.count.strikes++;
      break;
    case 'single':
    case 'double':
    case 'triple':
    case 'homerun':
      applyHit(ctx, play, result);
      break;
    case 'out':
      applyOut(ctx, play, result, batter);
      break;
  }
}

// ボール（4つ目なら四球。満塁なら押し出し）
function applyBall(ctx, play, doIntentionalWalk) {
  const {
    isTopInning, bases, outs, getCurrentBatter, getCurrentPitcher,
    updateBatterStats, updatePitcherStats, addAtBatResult, recordRunsToCurrentPitcher, batterAsRunner,
  } = ctx;
  play.count.balls++;
  // 敬遠: この1球で四球成立させる
  if (doIntentionalWalk) { play.count.balls = 4; }
  if (play.count.balls === 4) {
    // 打者成績: 四球

    // 選手個別成績を更新
    {
      const currentBatterPlayer = getCurrentBatter();
      const currentPitcherPlayer = getCurrentPitcher();
      const offenseTeamType = isTopInning ? 'away' : 'home';
      const defenseTeamType = isTopInning ? 'home' : 'away';

      updateBatterStats(currentBatterPlayer.id, offenseTeamType, {
        walks: 1
      });

      updatePitcherStats(currentPitcherPlayer.id, defenseTeamType, {
        walks: 1
      });
    }

    if (bases[0] && bases[1] && bases[2]) {
      isTopInning ? play.score.away++ : play.score.home++;

      // 押し出し: 投手の失点（自責の判定込み）と打者の打点。
      // ⚠ 以前は失点だけ足して自責点に入らず、打点も付いていなかった
      recordRunsToCurrentPitcher(1, outs, unearnedAt(bases, 2));
      updateBatterStats(getCurrentBatter().id, isTopInning ? 'away' : 'home', { rbis: 1 });
    } else {
      play.bases = forceAdvance(bases, batterAsRunner()).bases;
    }
    play.atBatOver = true;
    addAtBatResult(getCurrentBatter().id, isTopInning ? 'away' : 'home', '四球');
  }
}

// 死球。四球と同じ押し出し進塁だが、打数にも四球にも計上しない
function applyHitByPitch(ctx, play, result) {
  const {
    isTopInning, bases, outs, getCurrentBatter, getCurrentPitcher,
    updateBatterStats, updatePitcherStats, addAtBatResult, recordRunsToCurrentPitcher, batterAsRunner,
  } = ctx;
  {
    const b = getCurrentBatter();
    const pi = getCurrentPitcher();
    // 故障は作らないが、**疲労は大きく溜まる**（速い球ほど・体力が無いほど）
    updateBatterStats(b.id, isTopInning ? 'away' : 'home', {
      hitByPitch: 1,
      hbpFatigue: (result.hbpFatigue || 0)
    });
    updatePitcherStats(pi.id, isTopInning ? 'home' : 'away', {
      hitBatters: 1
    });
  }
  if (bases[0] && bases[1] && bases[2]) {
    isTopInning ? play.score.away++ : play.score.home++;
    recordRunsToCurrentPitcher(1, outs, unearnedAt(bases, 2));   // 押し出し（自責の判定込み）
    updateBatterStats(getCurrentBatter().id, isTopInning ? 'away' : 'home', { rbis: 1 });
  } else {
    play.bases = forceAdvance(bases, batterAsRunner()).bases;
  }
  play.atBatOver = true;
  addAtBatResult(getCurrentBatter().id, isTopInning ? 'away' : 'home', '死球');
}

// ストライク（3つ目なら三振）
function applyStrike(ctx, play) {
  const { isTopInning, getCurrentBatter, getCurrentPitcher, updateBatterStats, updatePitcherStats, addAtBatResult } = ctx;
  play.count.strikes++;
  if (play.count.strikes === 3) {
    // 打者成績: 三振

    // 選手個別成績を更新
    {
      const currentBatterPlayer = getCurrentBatter();
      const currentPitcherPlayer = getCurrentPitcher();
      const offenseTeamType = isTopInning ? 'away' : 'home';
      const defenseTeamType = isTopInning ? 'home' : 'away';

      updateBatterStats(currentBatterPlayer.id, offenseTeamType, {
        atBats: 1,
        strikeouts: 1
      });

      updatePitcherStats(currentPitcherPlayer.id, defenseTeamType, {
        outs: 1,
        strikeouts: 1
      });
    }

    play.outs++;
    play.atBatOver = true;
    recordFielding(ctx, 'catcher', { chance: 1 });   // 三振は捕手の刺殺
    addAtBatResult(getCurrentBatter().id, isTopInning ? 'away' : 'home', '三振');
  }
}

// 併殺打（自動の試合と同じ処理。判定は1球の計算 pitchEngine.js が行う）
function applyDoublePlay(ctx, play) {
  const { isTopInning, getCurrentBatter, getCurrentPitcher, updateBatterStats, updatePitcherStats, addAtBatResult } = ctx;
  // 一塁でのアウトの刺殺を記録する
  recordFielding(ctx, 'first', { chance: 1 });
  play.outs += 2;  // 2アウト追加
  play.bases[0] = false;  // 一塁ランナー消える
  play.atBatOver = true;
  // 打数と投手の2アウト（以前はどちらも記録されていなかった）
  updateBatterStats(getCurrentBatter().id, isTopInning ? 'away' : 'home', { atBats: 1 });
  updatePitcherStats(getCurrentPitcher().id, isTopInning ? 'home' : 'away', { outs: 2 });
  addAtBatResult(getCurrentBatter().id, isTopInning ? 'away' : 'home', '併殺');
}

// 安打（失策での出塁・中継ミスを含む）
function applyHit(ctx, play, result) {
  const {
    isTopInning, outs, getCurrentBatter, getCurrentPitcher, inningErrorOutsRef, takeEarnedRuns,
    updateBatterStats, updatePitcherStats, addAtBatResult, setTeamHits, setTeamErrors,
  } = ctx;
  // 失策での出塁は「安打」ではない（打数のみ加算）。
  // ⚠ 中継ミス（hitWithError）は安打のあとの失策なので、打者は安打で出塁している
  const reachedOnError = !!result.isError && !result.hitWithError;
  const { bases: updatedBases, runsScored: runs, unearnedScored = 0, outsMade: throwOuts = 0 } = advanceRunners(ctx, result.type, result.fieldingPosition, reachedOnError, !!result.extraAdvance);

  // 選手個別成績を更新
  {
    const currentBatterPlayer = getCurrentBatter();
    const currentPitcherPlayer = getCurrentPitcher();
    const offenseTeamType = isTopInning ? 'away' : 'home';
    const defenseTeamType = isTopInning ? 'home' : 'away';

    updateBatterStats(currentBatterPlayer.id, offenseTeamType, {
      atBats: 1,
      hits: (reachedOnError ? 0 : 1),
      doubles: (!reachedOnError && result.type === 'double' ? 1 : 0),
      triples: (!reachedOnError && result.type === 'triple' ? 1 : 0),
      homeruns: (!reachedOnError && result.type === 'homerun' ? 1 : 0),
      // 失策による得点には打点が付かない
      rbis: (reachedOnError ? 0 : runs)
    });

    // 失策が無ければアウトだったので「免れたアウト」を+1（走者本人の印は
    // advanceRunners が batterAsRunner(isError) で塁に持たせている）
    if (reachedOnError) inningErrorOutsRef.current++;
    const earned = takeEarnedRuns(runs, outs, unearnedScored);
    // ⚠ 被安打・被本塁打は以前一度も記録していなかった（采配した試合だけ被安打0）。
    //    積極進塁で刺した走者のアウトも投手の投球回に入る
    updatePitcherStats(currentPitcherPlayer.id, defenseTeamType, {
      runsAllowed: runs,
      earnedRuns: earned,
      hits: reachedOnError ? 0 : 1,
      homeruns: (!reachedOnError && result.type === 'homerun') ? 1 : 0,
      outs: throwOuts,
    });
  }

  // チーム別安打・打点をカウント（エラーの場合はエラーもカウント）
  // ⚠ 失策での出塁は安打ではない（チームの安打数にも数えない）
  if (isTopInning) {
    if (!reachedOnError) setTeamHits(prev => ({ ...prev, away: prev.away + 1 }));
    if (result.isError) {
      setTeamErrors(prev => ({ ...prev, home: prev.home + 1 }));
      recordFielding(ctx, result.errorPosition, { error: 1 });
    }
  } else {
    if (!reachedOnError) setTeamHits(prev => ({ ...prev, home: prev.home + 1 }));
    if (result.isError) {
      setTeamErrors(prev => ({ ...prev, away: prev.away + 1 }));
      recordFielding(ctx, result.errorPosition, { error: 1 });
    }
  }

  isTopInning ? (play.score.away += runs) : (play.score.home += runs);
  play.bases = updatedBases;
  // 捕殺: 積極進塁を狙って刺された走者はアウトになる
  if (throwOuts > 0) {
    play.outs += throwOuts;
  }
  play.atBatOver = true;
  {
    const hitLabel = reachedOnError ? '失策'
      : result.type === 'homerun' ? '本塁打' : result.type === 'triple' ? '三塁打' : result.type === 'double' ? '二塁打' : '安打';
    addAtBatResult(getCurrentBatter().id, isTopInning ? 'away' : 'home', hitLabel);
  }
}

// 打球のアウト（ゴロ・フライ・ライナー）。内野ゴロの進塁打とタッチアップもここ
function applyOut(ctx, play, result, batter) {
  const { isTopInning, getCurrentBatter, getCurrentPitcher, updateBatterStats, updatePitcherStats, addAtBatResult } = ctx;
  // 打者成績: アウト

  // 選手個別成績を更新
  {
    const currentBatterPlayer = getCurrentBatter();
    const currentPitcherPlayer = getCurrentPitcher();
    const offenseTeamType = isTopInning ? 'away' : 'home';
    const defenseTeamType = isTopInning ? 'home' : 'away';

    updateBatterStats(currentBatterPlayer.id, offenseTeamType, {
      atBats: 1
    });

    updatePitcherStats(currentPitcherPlayer.id, defenseTeamType, {
      outs: 1
    });
  }

  play.outs++;

  // 守備機会（刺殺・補殺）。内野ゴロは「捕った野手の補殺＋一塁手の刺殺」
  recordFielding(ctx, result.fieldingPosition, { chance: 1 });
  if (result.isGroundOut && result.fieldingPosition && result.fieldingPosition !== 'first') {
    recordFielding(ctx, 'first', { chance: 1 });
  }

  // 併殺打は1球の計算（pitchEngine.js）が 'double_play' として返す。
  // ⚠ 以前はここで采配の試合だけの写しの判定をしていた

  // 内野ゴロでの走者進塁（ゴロGO・進塁打）。詳細は baserunning.js 参照
  if (result.isGroundOut && !result.isOutfieldFly && play.outs < 3) {
    advanceOnGroundOut(ctx, play, result);
  }

  // タッチアップ判定（外野フライのみ）
  if (result.isOutfieldFly && play.outs < 3) {
    tagUp(ctx, play, result, batter);
  }

  play.atBatOver = true;
  {
    // スコアブックと同じ表記にする（遊ゴロ / 中飛 / 右直）。
    // 元は description から「アウト」を削るだけで、ゴロは3文字・
    // ライナーは4文字・フライは3文字とバラバラだった
    const desc = result.description || '';
    const pc = POSITION_NAMES[result.fieldingPosition] || '';
    const outLabel = desc.includes('ゴロ') ? (desc.replace('アウト', '') || 'ゴロ')
      : desc.includes('ライナー') ? (pc ? `${pc}直` : '直線')
      : desc.includes('フライ') ? (pc ? `${pc}飛` : '飛球')
      : (desc.replace('アウト', '').replace('（ポップフライ）', '') || 'アウト');
    addAtBatResult(getCurrentBatter().id, isTopInning ? 'away' : 'home', outLabel);
  }
}

// 内野ゴロの間の進塁（三塁走者の生還・二塁走者の三塁への進塁）
function advanceOnGroundOut(ctx, play, result) {
  const { isTopInning, outs, getDefenseTeam, getCurrentBatter, recordRunsToCurrentPitcher, updateBatterStats, setLastResult } = ctx;
  const dt = getDefenseTeam();
  const infPos = ['first', 'second', 'third', 'short'];
  const infVals = infPos.map(pos => {
    const pl = dt.players.find(p => p.position === pos && p.battingOrder >= 1 && !p._isDH);
    return pl?.fielding?.defense ?? 50;
  });
  const adv = resolveGroundOutAdvance({
    hasThird: !!play.bases[2], hasSecond: !!play.bases[1],
    infieldDefense: infVals.reduce((a, b) => a + b, 0) / infVals.length,
  });
  if (adv.scoreFromThird) {
    const unearned = unearnedAt(play.bases, 2);   // ⚠ 塁を空ける前に読む
    play.bases[2] = false;
    if (isTopInning) play.score.away++; else play.score.home++;
    recordRunsToCurrentPitcher(1, outs, unearned);
    // 内野ゴロの間の生還は打点（併殺の場合は付かない）
    updateBatterStats(getCurrentBatter().id, isTopInning ? 'away' : 'home', { rbis: 1 });
    setLastResult({ ...result, description: (result.description || 'アウト') + '（進塁打）' });
  }
  if (adv.secondToThird) { play.bases[2] = play.bases[1]; play.bases[1] = false; }
}

// 外野フライのタッチアップ（三塁走者の生還＝犠飛・二塁走者の三塁への進塁）
function tagUp(ctx, play, result, batter) {
  const { isTopInning, outs, getCurrentBatter, recordRunsToCurrentPitcher, updateBatterStats, setLastResult } = ctx;
  const throwbackChance = result.tagupThrowbackChance || 0;
  // 走者の速さは塁に居る走者本人のもの（識別できない旧形式は打者で近似）
  const tagupSpeed = (at) => (runnerOf(play.bases[at])?.speed ?? batter.speed) / 100;

  // 三塁ランナーがいる場合（ホーム進塁）
  if (play.bases[2]) {
    const tagupSuccess = Math.random() > (throwbackChance - tagupSpeed(2) * 0.3);
    if (tagupSuccess) {
      // ⚠ play.score（前の newScore）に足すこと。`setScore(prev => …)` は投球の最後の
      //    `setScore(newScore)` に上書きされ、犠飛の得点がスコアから消えていた
      //    （投手の失点にだけ入り、犠飛でのサヨナラも成立しなかった）
      if (isTopInning) play.score.away++; else play.score.home++;
      recordRunsToCurrentPitcher(1, outs, unearnedAt(play.bases, 2));
      updateBatterStats(getCurrentBatter().id, isTopInning ? 'away' : 'home', { rbis: 1 });
      play.bases[2] = false;
      setLastResult({ ...result, description: result.description + '（犠牲フライ）' });
    }
  }

  // 二塁ランナーの三塁進塁（三塁が空いている深いフライのみ）。
  // 以前は1塁走者まで無条件にタッグアップさせており、自動シミュレーション
  // （2塁走者のみ・確率0.4基準）より大幅に走者が進んでいた。
  if (play.bases[1] && !play.bases[2] && play.outs < 3) {
    if (Math.random() < 0.4 - throwbackChance * 0.5 + tagupSpeed(1) * 0.15) {
      play.bases[2] = play.bases[1];
      play.bases[1] = false;
    }
  }
}
