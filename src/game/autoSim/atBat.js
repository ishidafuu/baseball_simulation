// 自動の試合の1打席: 代打・継投の判断 → バント → 盗塁・暴投 → 1球ずつ → 結果を当てる。
// `createAtBat(env)` が1試合ぶんの `simulateAtBat` を作る（env は `simulateGame` が組む）。
//   env: gameState・observer・homeStarter/awayStarter（観測だけ）、選手の引き方
//        （getCurrentBatter/Pitcher/Catcher・buildDefense・addFieldingChance）、CPU の采配
//        （considerPinchHitter・considerMidInningPitcherChange・observeDecisions）、
//        得点の付け方（`runScoring.js` の scoreRun・chargedPitcherOf・creditRuns・forceAdvanceOnWalk・advanceOnBuntHit）。
//   下の場面の関数はそれぞれ env から要る分だけ取り出す。
// ⚠ 乱数を引く順番を変えない（固定の種の検査 `check:replay` が見ている）
import { hitByPitchFatigue } from '../pitchZone.js';
import { resolveGroundOutAdvance } from '../baserunning.js';
import { createSequence, lastCall } from '../pitchSequence.js';
import { simulatePitch, pitchArsenalOf } from '../pitchEngine.js';
import { advanceRunners } from './runnerAdvance.js';
import { attemptStolenBase } from './steal.js';
import { decideBunt, executeBunt } from './bunt.js';
import { buntFielderOf, BUNT_POPUP_FIELDER } from '../bunting.js';
import { watchAtBat, basesMask } from './atBatObserver.js';

// バントを決めた打席: 1球目に転がす（ファウルなら 0-1 から普通の打席に戻る）。
// 戻り値: over＝打席が終わったか、damage＝先発のダメージポイント
const playBunt = (env, { buntDecision, batter, pitcher, catcher, defense, defenseTeam, observed, observeSituation }) => {
  const { gameState, scoreRun, advanceOnBuntHit, addFieldingChance } = env;
  // 守備記録（刺殺＋補殺）。一塁で刺したら処理した野手と一塁手、本塁で刺したら処理した野手と捕手
  const fielder = buntResult => buntFielderOf(buntResult.quality);
  let over = false;
  let damage = 0;
  // `pitcher` は `defenseTeam.players` の中の選手そのもの（`getCurrentPitcher`）
  pitcher.currentStamina = Math.max(0, pitcher.currentStamina - 1);
  pitcher.gameStats.pitching.pitches++;

  observeSituation();
  const buntResult = executeBunt(buntDecision, batter, pitcher, catcher, defense, gameState.bases, gameState.outs);
  if (observed) {
    observed.bunt = buntDecision;
    observed.buntOutcome = buntResult.type;
    observed.pitches++;
    observed.result = buntResult;
  }

  if (buntResult.type === 'bunt_popup') {
    batter.gameStats.batting.atBats++;
    pitcher.gameStats.pitching.outs++;
    gameState.outs++;
    addFieldingChance(defenseTeam, BUNT_POPUP_FIELDER);
    over = true;
  } else if (buntResult.type === 'bunt_foul') {
    // ファウル → 0-1カウントで通常打席へ
    gameState.count = { balls: 0, strikes: 1 };
  } else if (buntResult.type === 'bunt_fair') {
    if (buntDecision === 'squeeze') {
      if (buntResult.squeezeRunnerSafe && gameState.bases[2]) {
        batter.gameStats.batting.rbis++;
        scoreRun(pitcher, gameState.bases[2]?._reachedOnError ? 1 : 0, gameState.bases[2]);
        damage += 10;
        gameState.bases[2] = false;
      } else if (!buntResult.squeezeRunnerSafe && gameState.bases[2]) {
        gameState.outs++;
        pitcher.gameStats.pitching.outs++;
        gameState.bases[2] = false;
        addFieldingChance(defenseTeam, fielder(buntResult));
        addFieldingChance(defenseTeam, 'catcher');
      }
      if (buntResult.batterOut) {
        pitcher.gameStats.pitching.outs++;
        gameState.outs++;
        batter.gameStats.batting.sacrificeBunts = (batter.gameStats.batting.sacrificeBunts || 0) + 1;
        addFieldingChance(defenseTeam, fielder(buntResult));
        addFieldingChance(defenseTeam, 'first');
      } else {
        batter.gameStats.batting.atBats++;
        batter.gameStats.batting.hits++;
        // 走者進塁 + 打者1塁
        advanceOnBuntHit(batter, pitcher);
      }
      damage += 4;
      over = true;
    } else if (buntDecision === 'sacrifice') {
      if (buntResult.batterOut) {
        pitcher.gameStats.pitching.outs++;
        gameState.outs++;
        batter.gameStats.batting.sacrificeBunts = (batter.gameStats.batting.sacrificeBunts || 0) + 1;
        addFieldingChance(defenseTeam, fielder(buntResult));
        addFieldingChance(defenseTeam, 'first');
        // 走者進塁（アウト3未満の場合）
        if (gameState.outs < 3) {
          if (gameState.bases[1]) {
            gameState.bases[2] = gameState.bases[1];
            gameState.bases[1] = false;
          }
          if (gameState.bases[0]) {
            gameState.bases[1] = gameState.bases[0];
            gameState.bases[0] = false;
          }
        }
      } else {
        batter.gameStats.batting.atBats++;
        batter.gameStats.batting.hits++;
        advanceOnBuntHit(batter, pitcher);
      }
      damage += 4;
      over = true;
    } else {
      // セーフティバント
      if (buntResult.batterOut) {
        batter.gameStats.batting.atBats++;
        pitcher.gameStats.pitching.outs++;
        gameState.outs++;
        addFieldingChance(defenseTeam, fielder(buntResult));
        addFieldingChance(defenseTeam, 'first');
      } else {
        batter.gameStats.batting.atBats++;
        batter.gameStats.batting.hits++;
        advanceOnBuntHit(batter, pitcher);
        damage += 4;
      }
      over = true;
    }
  }
  return { over, damage };
};

// 暴投・捕逸（走者がいる時のみ呼ぶ）: 投手の制球と捕手の守備で決まる。
// 守備の良い捕手はワンバウンドを確実に止め、走者の進塁を防ぐ。起きたら true
const rollWildPitch = (env, { pitcher, catcher, defenseTeam }) => {
  const { gameState, scoreRun, getCurrentPitcher } = env;
  const pControl = pitcher.pitching?.control ?? pitcher.control ?? 50;
  const cDef = catcher?.fielding?.defense ?? 50;
  // 制球50・捕手守備60 で1球あたり約0.8%。捕手守備が低いほど後逸が増える
  const wpRate = Math.max(0.001,
    0.010 * (1 - pControl / 200) * (1 - (cDef - 30) / 140));
  if (Math.random() < wpRate) {
    if (pitcher.gameStats?.pitching) pitcher.gameStats.pitching.wildPitches = (pitcher.gameStats.pitching.wildPitches || 0) + 1;
    // 全走者が1つ進塁（三塁走者は生還）
    for (let b = 2; b >= 0; b--) {
      if (!gameState.bases[b]) continue;
      const r = gameState.bases[b];
      gameState.bases[b] = false;
      if (b === 2) {
        scoreRun(getCurrentPitcher(defenseTeam), (r && r._reachedOnError) ? 1 : 0, r);
      } else {
        gameState.bases[b + 1] = r;
      }
    }
    return true;
  }
  return false;
};

// 1球の結果を打席・塁・成績に当てる（四球・死球・三振・ファウル・凡打・併殺・安打）。
// 戻り値: over＝打席が終わったか、damage＝先発のダメージポイント
const applyPitchResult = (env, { result, batter, pitcher, defenseTeam, defense }) => {
  const { gameState, scoreRun, chargedPitcherOf, creditRuns, forceAdvanceOnWalk, addFieldingChance } = env;
  let over = false;
  let damage = 0;
  switch (result.type) {
    case 'ball':
      gameState.count.balls++;
      if (gameState.count.balls === 4) {
        // 四球
        batter.gameStats.batting.walks++;
        pitcher.gameStats.pitching.walks++;
        damage += 4; // 四球=4ダメージ
        damage += 10 * forceAdvanceOnWalk(batter, pitcher); // 押し出しの失点=10ダメージ
        over = true;
      }
      break;

    case 'hit_by_pitch': {
      // 死球。四球と同じ押し出し進塁だが、打数にも四球にも計上しない
      batter.gameStats.batting.hitByPitch++;
      pitcher.gameStats.pitching.hitBatters++;
      // 故障は作らないが、**疲労は大きく溜まる**（速い球ほど・体力が無いほど）
      batter.gameStats.batting.hbpFatigue =
        (batter.gameStats.batting.hbpFatigue || 0)
        + hitByPitchFatigue(result.velocity, batter.physical?.bodyStamina ?? 50);
      damage += 4;
      damage += 10 * forceAdvanceOnWalk(batter, pitcher);
      over = true;
      break;
    }

    case 'called_strike':
    case 'swinging_strike':
      gameState.count.strikes++;
      if (gameState.count.strikes === 3) {
        // 三振
        batter.gameStats.batting.atBats++;
        batter.gameStats.batting.strikeouts++;
        addFieldingChance(defenseTeam, 'catcher');   // 三振は捕手の刺殺
        pitcher.gameStats.pitching.outs++;
        pitcher.gameStats.pitching.strikeouts++;
        gameState.outs++;
        over = true;
      }
      break;

    case 'foul':
    case 'foul_2strike':
      if (gameState.count.strikes < 2) {
        gameState.count.strikes++;
      }
      // 2ストライク時のファウルはカウント変わらず
      break;

    case 'out': {
      batter.gameStats.batting.atBats++;
      pitcher.gameStats.pitching.outs++;
      gameState.outs++;

      // 守備機会を記録（アウトにした野手）
      addFieldingChance(defenseTeam, result.fieldingPosition);
      // **送球を受けた側にも刺殺が付く**。内野ゴロのアウトは
      // 「捕った野手の補殺 ＋ 一塁手の刺殺」の2つが記録される。
      // これが無いと一塁手の守備機会が実NPBの9.5に対し1.1しか出ず、
      // 守備率が事実上測定できない（三振の捕手も同様）
      if (result.isGroundOut && result.fieldingPosition && result.fieldingPosition !== 'first') {
        addFieldingChance(defenseTeam, 'first');
      }

      // 内野ゴロでの走者進塁（ゴロGO・進塁打）。詳細は baserunning.js 参照
      if (result.isGroundOut && gameState.outs < 3) {
        const inf = ['first', 'second', 'third', 'short'].map(p => defense[p]?.defense ?? 50);
        const adv = resolveGroundOutAdvance({
          hasThird: !!gameState.bases[2], hasSecond: !!gameState.bases[1],
          infieldDefense: inf.reduce((a, b) => a + b, 0) / inf.length,
          // ⚠ 塁上は選手そのもの（走力は physical.speed）。以前は `.speed` を読んで
          //    常に 50 になり、俊足でも鈍足でもゴロでの進塁率が同じだった
          thirdSpeed: gameState.bases[2]?.physical?.speed ?? 50,
          secondSpeed: gameState.bases[1]?.physical?.speed ?? 50,
        });
        if (adv.scoreFromThird) {
          const unearned = gameState.bases[2]?._reachedOnError ? 1 : 0;
          const runner = gameState.bases[2];
          gameState.bases[2] = false;
          batter.gameStats.batting.rbis++;
          scoreRun(pitcher, unearned, runner);
          damage += 10; // 失点=10ダメージ
        }
        if (adv.secondToThird) {
          gameState.bases[2] = gameState.bases[1];
          gameState.bases[1] = false;
        }
      }

      // 外野フライでのタッグアップ（犠牲フライ・進塁）
      if (result.isOutfieldFly && gameState.outs < 3) {
        // 3塁走者のタッグアップ（犠牲フライ）
        if (gameState.bases[2]) {
          const throwbackChance = result.tagupThrowbackChance || 0;
          if (Math.random() >= throwbackChance) {
            // 送球間に合わず得点
            const sfUnearned = gameState.bases[2]?._reachedOnError ? 1 : 0;
            const sfRunner = gameState.bases[2];
            gameState.bases[2] = false;
            batter.gameStats.batting.rbis++;
            // 犠牲フライは打数に入れない（上で足した1を戻し、犠飛として数える）
            batter.gameStats.batting.atBats--;
            batter.gameStats.batting.sacrificeFlies = (batter.gameStats.batting.sacrificeFlies || 0) + 1;
            scoreRun(pitcher, sfUnearned, sfRunner);
            damage += 10; // 失点=10ダメージ
          } else {
            gameState.bases[2] = false;
            gameState.outs++;
            pitcher.gameStats.pitching.outs++;
          }
        }
        // 2塁走者のタッグアップ進塁（深いフライ時）
        if (gameState.bases[1] && !gameState.bases[2] && gameState.outs < 3) {
          const advanceChance = 0.4 - (result.tagupThrowbackChance || 0) * 0.5;
          if (Math.random() < advanceChance) {
            gameState.bases[2] = gameState.bases[1]; // 走者参照を維持
            gameState.bases[1] = false;
          }
        }
      }

      over = true;
      break;
    }

    case 'double_play':
      // 二塁のピボット(fieldingPosition)＋一塁でのアウトで刺殺2つ
      addFieldingChance(defenseTeam, 'first');
      batter.gameStats.batting.atBats++;
      pitcher.gameStats.pitching.outs += 2;
      gameState.outs += 2;
      gameState.bases[0] = false;
      over = true;
      break;

    case 'single':
    case 'double':
    case 'triple':
    case 'homerun':
      // 失策による出塁は「ヒット扱い」で単打として処理されるが、自責点上は非自責走者。
      // また失策が無ければアウトだったので、そのイニングの想定アウト数を1つ増やす。
      // 中継ミス（`hitWithError`）は安打のあとの失策なので、打者は安打で出塁している
      const reachedOnError = !!result.isError && !result.hitWithError;
      if (reachedOnError) {
        batter._reachedOnError = true;   // 失策出塁の走者＝この走者の生還は非自責
        gameState.inningErrorOuts++;     // 失策が無ければアウトだった＝想定アウトを1つ加算
      }
      const { bases: newBases, runsScored, outsMade, assistBy, scored } =
        advanceRunners(result.type, gameState.bases, defense, batter, !!result.extraAdvance,
          result.fieldingPosition || null, gameState.outs);
      batter.gameStats.batting.atBats++;
      // 失策での出塁は「安打」ではない（打数のみ加算し、打点も付かない）。
      // ここを安打扱いにすると失策が増えるほどリーグ打率が上振れする。
      if (!reachedOnError) {
        batter.gameStats.batting.hits++;
        batter.gameStats.batting.rbis += runsScored;
        if (result.type === 'double') batter.gameStats.batting.doubles = (batter.gameStats.batting.doubles || 0) + 1;
        if (result.type === 'triple') batter.gameStats.batting.triples = (batter.gameStats.batting.triples || 0) + 1;
        if (result.type === 'homerun') batter.gameStats.batting.homeruns++;
      }
      // ダメージポイント: 単打=4, 長打(二塁打/三塁打/本塁打)=6, 失点=10×得点数
      damage += (result.type === 'single') ? 4 : 6;
      damage += runsScored * 10;

      // 投手の被安打・被本塁打を記録（失策出塁は被安打にしない）
      if (!reachedOnError) {
        pitcher.gameStats.pitching.hits = (pitcher.gameStats.pitching.hits || 0) + 1;
        if (result.type === 'homerun') pitcher.gameStats.pitching.homeruns = (pitcher.gameStats.pitching.homeruns || 0) + 1;
      }

      // エラー記録（守備側の該当野手）
      if (result.isError && result.errorPosition) {
        const errorFielder = defenseTeam.players.find(p => p.position === result.errorPosition && p.battingOrder >= 1 && !p._isDH);
        if (errorFielder) {
          errorFielder.gameStats.fielding.errors++;
          errorFielder.gameStats.fielding.chances++;
        }
      }

      if (gameState.isTopInning) gameState.score.away += runsScored;
      else gameState.score.home += runsScored;

      // 失点は走者を出した投手に1人ずつ付ける（`chargedPitcherOf`）。
      // 自責点: 失策で出塁した走者の生還は除外。さらに失策が無ければ既に3アウトだった場合、
      // そのイニングの以降の得点は全て非自責（公式のイニング再構成ルール）。
      for (const runner of scored) {
        const charged = chargedPitcherOf(runner, pitcher);
        charged.gameStats.pitching.runsAllowed += 1;
        creditRuns(charged, 1, runner?._reachedOnError ? 1 : 0);
      }
      // 捕殺（走者を本塁/塁上で刺した）→ アウトを加算し、送球した野手に記録
      if (outsMade > 0) {
        gameState.outs += outsMade;
        pitcher.gameStats.pitching.outs = (pitcher.gameStats.pitching.outs || 0) + outsMade;
        if (assistBy) {
          const assistFielder = defenseTeam.players.find(p => p.position === assistBy && p.battingOrder >= 1 && !p._isDH);
          if (assistFielder?.gameStats?.fielding) {
            assistFielder.gameStats.fielding.assists = (assistFielder.gameStats.fielding.assists || 0) + 1;
            assistFielder.gameStats.fielding.chances++;
          }
        }
      }
      gameState.bases = newBases;
      over = true;
      break;
  }
  return { over, damage };
};

export const createAtBat = (env) => {
  const {
    gameState, observer, getCurrentBatter, getCurrentPitcher, getCurrentCatcher, buildDefense,
    considerPinchHitter, considerMidInningPitcherChange, observeDecisions,
  } = env;

  // 打席シミュレーション
  return () => {
    const offenseTeam = gameState.isTopInning ? gameState.awayTeam : gameState.homeTeam;
    const defenseTeam = gameState.isTopInning ? gameState.homeTeam : gameState.awayTeam;

    let batter = getCurrentBatter(offenseTeam);
    let pitcher = getCurrentPitcher(defenseTeam);

    if (!batter) {
      console.error('打者が取得できません', offenseTeam);
      return;
    }
    if (!pitcher) {
      console.error('投手が取得できません', defenseTeam);
      return;
    }

    const scheduledBatterId = observer ? batter.id : null;
    // AI監督: 代打を検討
    batter = considerPinchHitter(offenseTeam, batter);
    // 失策で出た印は塁に居る間だけのもの。⚠ 以前はイニングの頭でしか消さず、
    //    打者一巡で同じ回にまた打席に立つと、安打で出ても非自責の走者のままだった
    delete batter._reachedOnError;

    // AI監督: 打席間のピンチ投手交代（ランナー状況・スタミナ考慮）
    considerMidInningPitcherChange(defenseTeam, pitcher, gameState);
    // ⚠ 交代したらこの打者には**新しい投手**が投げる。以前は交代前に取った
    //    `const pitcher` のまま打席を進めており、全打席の約6%で交代済みの投手が投げていた
    //    （左のワンポイントは狙った左打者ではなく次の打者と対戦していた）
    pitcher = getCurrentPitcher(defenseTeam) || pitcher;
    // 塁に出たら、この打者の生還の失点はこの投手に付く（`chargedPitcherOf`。救援が引き継いでも）
    batter._chargedToId = pitcher?.id ?? null;
    observeDecisions();   // この打者に投げる投手を登板順に記録（登板時の点差つき）
    const catcher = getCurrentCatcher(defenseTeam);
    const defense = buildDefense(defenseTeam);

    // 対人版から明示的に指定された時だけ観測する（`atBatObserver.js`）
    const { observed, observeReplay, observeSituation, finish: finishObserving } = watchAtBat(env,
      { batter, pitcher, catcher, offenseTeam, defenseTeam, scheduledBatterId });

    let atBatOver = false;
    let pitchCount = 0;
    const maxPitches = 20;
    // 打席ごとの配球メモリ（前球の位置・球速・引き出し）。pitchSequence.js
    const sequence = createSequence();
    const pitchArsenal = pitchArsenalOf(pitcher);
    gameState._stolenAttempted = false;
    let atBatDamagePoints = 0; // この打席で先発に蓄積するダメージポイント

    // AI監督: バント判定（投球ループ前に決定）
    const buntDecision = decideBunt(batter, offenseTeam, gameState);
    if (buntDecision) {
      const bunt = playBunt(env, { buntDecision, batter, pitcher, catcher, defense, defenseTeam, observed, observeSituation });
      atBatOver = bunt.over;
      atBatDamagePoints += bunt.damage;
    }

    const isWalkOff = () => !gameState.isTopInning && gameState.inning >= 9
      && gameState.score.home > gameState.score.away;
    if (buntDecision) observeReplay('bunt', { result: observed?.buntOutcome || null, completed: atBatOver });
    while (!atBatOver && pitchCount < maxPitches) {
      // 暴投・盗塁の悪送球でサヨナラの走者が還ったら、その時点で試合終了
      if (isWalkOff()) break;
      pitchCount++;

      // AI監督: 盗塁を検討（各球で検討、ただし1打席1回まで）
      if (pitchCount <= 3 && gameState.outs < 2 && !gameState._stolenAttempted) {
        const stealBefore = observed ? {outs:pitcher.gameStats.pitching.outs,risp:!!(gameState.bases[1] || gameState.bases[2])} : null;
        const stealResult = attemptStolenBase(env, offenseTeam, defenseTeam);
        if (observed && pitcher.gameStats.pitching.outs > stealBefore.outs) observer.runnerOut?.({...observed,risp:stealBefore.risp,outs:pitcher.gameStats.pitching.outs-stealBefore.outs,endBases:basesMask(gameState.bases)});
        if (stealResult) gameState._stolenAttempted = true;
        if (stealResult) observeReplay('steal', { success: stealResult.success, base: stealResult.base });
        if (stealResult && !stealResult.success && gameState.outs >= 3) {
          // 盗塁死で3アウトなら打席終了
          atBatOver = true;
          break;
        }
      }

      // 暴投・捕逸（走者がいる時のみ。`rollWildPitch`）
      if (gameState.bases.some(Boolean) && rollWildPitch(env, { pitcher, catcher, defenseTeam })) {
        observeReplay('wild_pitch');
      }

      // ⚠ 盗塁の悪送球・暴投でサヨナラの走者が還ったら、この球の結果は出さない。
      //    ループ先頭の判定だけだと、同じ球の中で決まったサヨナラの後にもう1球投げ、
      //    打席の結果（三振・安打など）まで記録していた
      if (isWalkOff()) break;

      // 投手のスタミナを取得
      const pitcherStamina = pitcher.currentStamina;

      // チームの作戦設定を取得
      const offenseStrategy = (gameState.isTopInning ? gameState.awayTeam : gameState.homeTeam).strategy;
      const defenseStrategy = (gameState.isTopInning ? gameState.homeTeam : gameState.awayTeam).strategy;

      // 一球シミュレーション。中身は pitchEngine.js（采配の試合と共用の正本）
      // 前球の記録は simulatePitch 内で sequence に積まれる（緩急・対角の判定に使う）
      if (observed) {
        observeSituation();
        observed.twoStrikes ||= gameState.count.strikes >= 2;
      }
      const { result, guessRight } = simulatePitch({
        batterPlayer: batter, pitcherPlayer: pitcher, catcherPlayer: catcher, defense, count: gameState.count,
        pitcherStamina, bases: gameState.bases, outs: gameState.outs, sequence, offenseStrategy, defenseStrategy,
        pitchArsenal, observer,
      });
      if (observed) {
        observed.pitches++;
        observed.calls++;
        if (guessRight) observed.reads++;
        observed.result = result;
        if (result.type === 'foul') {
          observed.fouls++;
          if (gameState.count.strikes >= 2) observed.twoStrikeFouls=(observed.twoStrikeFouls || 0)+1;
        }
      }

      // スタミナ減少
      pitcher.currentStamina = Math.max(0, pitcher.currentStamina - 1);
      pitcher.gameStats.pitching.pitches++;

      // 結果処理（`applyPitchResult`）
      const applied = applyPitchResult(env, { result, batter, pitcher, defenseTeam, defense });
      atBatOver = applied.over;
      atBatDamagePoints += applied.damage;
      observeReplay('pitch', {
        pitchResult: result.type,
        result: result.isError && !result.hitWithError ? 'error' : result.type === 'ball' && gameState.count.balls >= 4 ? 'walk'
          : ['called_strike', 'swinging_strike'].includes(result.type) && gameState.count.strikes >= 3 ? 'strikeout' : result.type,
        completed: atBatOver,
        pitch: lastCall(sequence) ? { ...lastCall(sequence) } : null,
      });
    }

    finishObserving();

    // 先発投手のダメージポイント積算（先発のみに適用）
    const dmgTeamKey = defenseTeam === gameState.homeTeam ? 'home' : 'away';
    const isStarterOnMound = !gameState.reliefTracking[dmgTeamKey].currentRelieverId;
    if (isStarterOnMound && atBatDamagePoints > 0) {
      gameState.starterDamagePoints[dmgTeamKey] += atBatDamagePoints;
    }

    // リリーフ投手の対戦打者数を追跡
    const teamKeyForReliefBatter = defenseTeam === gameState.homeTeam ? 'home' : 'away';
    const reliefTrackBatter = gameState.reliefTracking[teamKeyForReliefBatter];
    if (reliefTrackBatter.currentRelieverId === pitcher.id) {
      reliefTrackBatter.relieverBattersFaced++;
    }

    // カウントリセット & 打順進行
    gameState.count = { balls: 0, strikes: 0 };
    offenseTeam.currentBatterOrder++;
    if (offenseTeam.currentBatterOrder > 9) offenseTeam.currentBatterOrder = 1;
  };
};
