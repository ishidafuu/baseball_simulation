// ============================================================
// 采配の試合: バント（手動操作の「バント」「スクイズ」のボタン）
//
// useManagedGame.jsx の handleBunt の中身（2026-12-04 に中身は動かさず移した）。
// 局面（カウント・アウト・塁・得点・打席が終わったか）は play に写して回し、最後にまとめて state へ入れる
// （throwPitch.js と同じ形。前は newCount / newOuts / newBases / newScore / atBatOver の変数だった）。
// 守備記録（刺殺・補殺）は自動の試合と同じく bunting.js の buntFielderOf で付ける（以前は付いていなかった）。
// ⚠ 3アウトの処理は1球のほう（pitchInningEnd.js）と書き方が違う（>= 3・判定の並び・回の得点の数え方）。
//    動きを変えないために別のまま置いている。
//
// ctx はフックが描画のたびに作る managedCtx（その描画の時点の state の値）。
// ============================================================
import { classifyBuntContact, rollBuntQuality, buntFieldDefense, buntThrowOutChance, squeezeHomeThrowChance, buntFielderOf, BUNT_POPUP_FIELDER } from '../bunting.js';
import { recordFielding } from './runners.js';
import { forceAdvance, isUnearnedRunner, unearnedAt } from '../baseState.js';
import { conditionBattingMod } from '../condition.js';
import { noteAtBatEnd, noteHalfInningEnd, staminaOf, setStamina } from '../managedTactics.js';
import { appendGameLog } from './gameLog.js';

export function executeBunt(ctx) {
  const {
    count, outs, bases, score, isTopInning,
    applyCpuTactics, getCurrentBatter, getCurrentPitcher, getCurrentCatcher, getDefenseTeam,
    tacticsMemoryRef, setCurrentStamina, updatePitcherStats, updateBatterStats, addAtBatResult,
    setLastResult, setGameLog,
  } = ctx;
  if (!count || count.balls === undefined) return;
  // CPU の采配は throwPitch と同じく打席の頭（0-0）で先に走らせる。交代したらこのバントはしない
  // ⚠ 以前は初球のバントだと CPU の継投・守備固め・代打が飛ばされていた
  if (count.balls === 0 && count.strikes === 0 && applyCpuTactics()) return;

  const currentBatter = getCurrentBatter();
  const currentPitcher = getCurrentPitcher();
  const currentCatcher = getCurrentCatcher();
  const defenseTeam = getDefenseTeam();

  const bCondMod = conditionBattingMod(currentBatter.condition);

  const buntSkill = currentBatter.batting?.bunt || 30;
  const meet = (currentBatter.batting?.meet || 50) + bCondMod.meet;
  const speed = currentBatter.physical?.speed || 50;

  // バント種別を状況から自動判定
  let buntType = 'safety';
  if (bases[2] && outs <= 1) {
    buntType = 'squeeze';
  } else if ((bases[0] || bases[1]) && outs <= 1) {
    buntType = 'sacrifice';
  }

  // スタミナ消費（1球分。投手ごとに持つ）
  {
    const left = Math.max(0, staminaOf(tacticsMemoryRef.current, currentPitcher) - 1);
    setStamina(tacticsMemoryRef.current, currentPitcher, left);
    setCurrentStamina(left);
  }
  {
    const defenseTeamType = isTopInning ? 'home' : 'away';
    updatePitcherStats(currentPitcher.id, defenseTeamType, {
      pitches: 1
    });
  }

  // Step 1: フェア/ファウル/フライ（式は `bunting.js` で自動シミュと共有）
  const contact = classifyBuntContact(Math.random() * 100, buntSkill, meet);

  // バントの後の局面（前の newOuts / newBases / newScore / newCount / atBatOver）。
  // buntHit: 先発のダメージ（noteAtBatEnd）で単打に数える
  const play = {
    outs,
    bases: [...bases],
    score: { ...score },
    count: { ...count },
    atBatOver: false,
    buntHit: false,
  };

  if (contact === 'popup') {
    // バントフライ → アウト
    play.outs++;
    {
      const offenseTeamType = isTopInning ? 'away' : 'home';
      const defenseTeamType = isTopInning ? 'home' : 'away';
      updateBatterStats(currentBatter.id, offenseTeamType, { atBats: 1 });
      updatePitcherStats(currentPitcher.id, defenseTeamType, { outs: 1 });
    }
    recordFielding(ctx, BUNT_POPUP_FIELDER, { chance: 1 });
    setLastResult({ description: 'バントフライ アウト' });
    addAtBatResult(currentBatter.id, isTopInning ? 'away' : 'home', 'バ飛');
    play.atBatOver = true;
  } else if (contact === 'foul') {
    // バントファウル
    if (count.strikes >= 2) {
      // 2ストライクからのバントファウルは三振
      play.outs++;
      {
        const offenseTeamType = isTopInning ? 'away' : 'home';
        const defenseTeamType = isTopInning ? 'home' : 'away';
        updateBatterStats(currentBatter.id, offenseTeamType, {
          atBats: 1,
          strikeouts: 1
        });
        updatePitcherStats(currentPitcher.id, defenseTeamType, {
          outs: 1,
          strikeouts: 1
        });
      }
      recordFielding(ctx, 'catcher', { chance: 1 });   // 三振は捕手の刺殺（1球のほうと同じ）
      setLastResult({ description: 'バントファウル → 三振！' });
      addAtBatResult(currentBatter.id, isTopInning ? 'away' : 'home', '三振');
      play.atBatOver = true;
    } else {
      play.count = { ...count, strikes: count.strikes + 1 };
      setLastResult({ description: 'バントファウル' });
      setGameLog(prev => appendGameLog(prev, { description: 'バントファウル' }));
    }
  } else {
    // フェアバント
    resolveFairBunt(ctx, play, { buntType, buntSkill, meet, speed, currentBatter, currentPitcher, currentCatcher, defenseTeam });
  }

  endBuntPlay(ctx, play, { currentPitcher });
}

// バント安打の進塁。一塁が埋まっていれば押し出し、二塁だけなら三塁へ進める。
// ⚠ 以前は満塁のバント安打で三塁走者を上書きしており、1点と走者が消えていた。
//    二塁走者を三塁へ送ったら二塁を空けること（二塁にも残ると走者が1人増える）
function advanceOnBuntHit(ctx, play, currentBatter) {
  const { isTopInning, outs, setTeamHits, batterAsRunner, recordRunsToCurrentPitcher, updateBatterStats } = ctx;
  const offense = isTopInning ? 'away' : 'home';
  play.buntHit = true;
  setTeamHits(prev => ({ ...prev, [offense]: prev[offense] + 1 }));
  if (!play.bases[0] && play.bases[1] && !play.bases[2]) { play.bases[2] = play.bases[1]; play.bases[1] = false; }
  const fa = forceAdvance(play.bases, batterAsRunner());
  play.bases = fa.bases;
  if (fa.scored.length) {
    isTopInning ? play.score.away++ : play.score.home++;
    recordRunsToCurrentPitcher(1, outs, isUnearnedRunner(fa.scored[0]) ? 1 : 0);
    updateBatterStats(currentBatter.id, isTopInning ? 'away' : 'home', { rbis: 1 });
  }
}

// フェアバント: 打者を一塁で刺せるか、スクイズなら三塁走者が還れるか
function resolveFairBunt(ctx, play, { buntType, buntSkill, meet, speed, currentBatter, currentPitcher, currentCatcher, defenseTeam }) {
  const { isTopInning, outs, updateBatterStats, updatePitcherStats, addAtBatResult, recordRunsToCurrentPitcher, setLastResult } = ctx;
  const quality = rollBuntQuality(buntSkill, meet);

  const fieldOf = (pos) => defenseTeam.players
    .find(p => p.position === pos && p.battingOrder >= 1 && !p._isDH)?.fielding?.defense;
  const avgFieldDef = buntFieldDefense(
    fieldOf('pitcher'), fieldOf('first'), fieldOf('third'),
    currentCatcher?.fielding?.defense);
  const batterOut = Math.random() * 100 < buntThrowOutChance(buntType, speed, quality, avgFieldDef);

  const offenseTeamType = isTopInning ? 'away' : 'home';
  const defenseTeamType = isTopInning ? 'home' : 'away';
  // 守備記録（刺殺＋補殺）。一塁で刺したら処理した野手と一塁手、本塁で刺したら処理した野手と捕手
  // （自動の試合 autoSim/atBat.js の playBunt と同じ）
  const creditOut = (base) => {
    recordFielding(ctx, buntFielderOf(quality), { chance: 1 });
    recordFielding(ctx, base, { chance: 1 });
  };

  if (buntType === 'squeeze') {
    // スクイズ: 3塁ランナーの生還判定
    let squeezeRunnerSafe = true;
    if (play.bases[2]) {
      squeezeRunnerSafe = Math.random() * 100 >= squeezeHomeThrowChance(quality, avgFieldDef);

      if (squeezeRunnerSafe) {
        isTopInning ? play.score.away++ : play.score.home++;
        recordRunsToCurrentPitcher(1, outs, unearnedAt(play.bases, 2));
        updateBatterStats(currentBatter.id, offenseTeamType, { rbis: 1 });   // スクイズは打点
        play.bases[2] = false;
      } else {
        play.outs++;
        updatePitcherStats(currentPitcher.id, defenseTeamType, { outs: 1 });
        play.bases[2] = false;
        creditOut('catcher');
      }
    }

    if (batterOut) {
      play.outs++;
      updatePitcherStats(currentPitcher.id, defenseTeamType, { outs: 1 });
      updateBatterStats(currentBatter.id, offenseTeamType, {
        sacrificeBunts: 1
      });
      creditOut('first');
      const qualityText = quality === 'dead' ? '絶妙な' : quality === 'hard' ? '強い' : '';
      setLastResult({ description: `${qualityText}スクイズ${squeezeRunnerSafe ? '成功！' : '（本塁封殺）'}` });
      addAtBatResult(currentBatter.id, offenseTeamType, '犠打');
    } else {
      updateBatterStats(currentBatter.id, offenseTeamType, {
        atBats: 1,
        hits: 1
      });
      updatePitcherStats(currentPitcher.id, defenseTeamType, { hits: 1 });   // バント安打も被安打
      advanceOnBuntHit(ctx, play, currentBatter);
      setLastResult({ description: 'スクイズバント安打！' });
      addAtBatResult(currentBatter.id, offenseTeamType, '安打');
    }
    play.atBatOver = true;
  } else if (buntType === 'sacrifice') {
    if (batterOut) {
      play.outs++;
      updatePitcherStats(currentPitcher.id, defenseTeamType, { outs: 1 });
      updateBatterStats(currentBatter.id, offenseTeamType, {
        sacrificeBunts: 1
      });
      creditOut('first');
      if (play.outs < 3) {
        if (play.bases[1]) { play.bases[2] = play.bases[1]; play.bases[1] = false; }
        if (play.bases[0]) { play.bases[1] = play.bases[0]; play.bases[0] = false; }
      }
      const qualityText = quality === 'dead' ? '絶妙な' : quality === 'hard' ? '強い' : '';
      setLastResult({ description: `${qualityText}犠打成功` });
      addAtBatResult(currentBatter.id, offenseTeamType, '犠打');
    } else {
      updateBatterStats(currentBatter.id, offenseTeamType, {
        atBats: 1,
        hits: 1
      });
      updatePitcherStats(currentPitcher.id, defenseTeamType, { hits: 1 });   // バント安打も被安打
      advanceOnBuntHit(ctx, play, currentBatter);
      setLastResult({ description: 'バント安打！' });
      addAtBatResult(currentBatter.id, offenseTeamType, '安打');
    }
    play.atBatOver = true;
  } else {
    // セーフティバント
    if (batterOut) {
      play.outs++;
      updateBatterStats(currentBatter.id, offenseTeamType, { atBats: 1 });
      updatePitcherStats(currentPitcher.id, defenseTeamType, { outs: 1 });
      creditOut('first');
      setLastResult({ description: 'セーフティバント失敗' });
      addAtBatResult(currentBatter.id, offenseTeamType, 'バ失');
    } else {
      updateBatterStats(currentBatter.id, offenseTeamType, {
        atBats: 1,
        hits: 1
      });
      updatePitcherStats(currentPitcher.id, defenseTeamType, { hits: 1 });   // バント安打も被安打
      advanceOnBuntHit(ctx, play, currentBatter);
      setLastResult({ description: 'セーフティバント成功！' });
      addAtBatResult(currentBatter.id, offenseTeamType, '安打');
    }
    play.atBatOver = true;
  }
}

// バントの後の3アウトチェンジ・サヨナラ・打席の終わり、局面を state へ入れる
function endBuntPlay(ctx, play, { currentPitcher }) {
  const {
    inning, isTopInning, gameOver, score, inningScores, homeTeam, awayTeam, maxExtraInnings,
    tacticsMemoryRef, setInningScores, setExtraInningScores, setGameOver, setLastResult,
    setIsTopInning, setInning, resetEarnedRunTracking, advanceBatter,
    setCount, setOuts, setBases, setScore,
  } = ctx;
  const offense = isTopInning ? 'away' : 'home';
  const recordBuntInningScore = () => {
    if (inning <= 9) {
      setInningScores(prev => {
        const next = { ...prev, [offense]: [...prev[offense]] };
        const priorRuns = next[offense].slice(0, inning - 1).filter(v => v !== null).reduce((sum, v) => sum + v, 0);
        next[offense][inning - 1] = play.score[offense] - priorRuns;
        return next;
      });
    } else {
      setExtraInningScores(prev => {
        const next = { ...prev, [offense]: [...prev[offense]] };
        const regularRuns = inningScores[offense].filter(v => v !== null).reduce((sum, v) => sum + v, 0);
        const priorExtraRuns = next[offense].slice(0, inning - 10).reduce((sum, v) => sum + (v || 0), 0);
        next[offense][inning - 10] = play.score[offense] - regularRuns - priorExtraRuns;
        return next;
      });
    }
  };

  // 3アウトチェンジ
  const halfInningEnded = play.outs >= 3;
  if (halfInningEnded) {
    play.outs = 0;
    play.bases = [false, false, false];
    play.atBatOver = true;
    recordBuntInningScore();

    if (inning >= 9 && !isTopInning && play.score.home > play.score.away && !gameOver) {
      setGameOver(true);
      setLastResult({ description: `試合終了！ ${homeTeam.name} の勝利！` });
    } else if (inning >= 9 && isTopInning && play.score.home > play.score.away && !gameOver) {
      setGameOver(true);
      setLastResult({ description: `試合終了！ ${homeTeam.name} の勝利！` });
    } else if (inning >= 9 && !isTopInning && play.score.home !== play.score.away && !gameOver) {
      setGameOver(true);
      setLastResult({ description: `試合終了！ ${play.score.home > play.score.away ? homeTeam.name : awayTeam.name} の勝利！` });
    } else if (inning >= maxExtraInnings && !isTopInning && !gameOver) {
      setGameOver(true);
      setLastResult({ description: `試合終了！ 延長${maxExtraInnings}回 引き分け` });
    } else {
      if (isTopInning) {
        setIsTopInning(false);
        resetEarnedRunTracking(); // 自責点判定はイニング単位
      } else {
        setIsTopInning(true);
        resetEarnedRunTracking(); // 自責点判定はイニング単位
        setInning(inning + 1);
      }
    }
  }

  // サヨナラ判定
  if (!halfInningEnded && inning >= 9 && !isTopInning && play.score.home > play.score.away && !gameOver) {
    recordBuntInningScore();
    setGameOver(true);
    setLastResult({ description: `サヨナラ！ ${homeTeam.name} の勝利！` });
  }

  if (play.atBatOver) {
    play.count = { balls: 0, strikes: 0 };
    advanceBatter();
    noteAtBatEnd(tacticsMemoryRef.current, {
      defenseSide: isTopInning ? 'home' : 'away', pitcherId: currentPitcher?.id,
      kind: play.buntHit ? 'single' : 'out', runs: isTopInning ? play.score.away - score.away : play.score.home - score.home,
    });
  }
  if (halfInningEnded) noteHalfInningEnd(tacticsMemoryRef.current);

  setCount(play.count);
  setOuts(play.outs);
  setBases(play.bases);
  setScore(play.score);
}
