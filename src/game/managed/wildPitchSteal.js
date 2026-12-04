// ============================================================
// 采配の試合: 打席の途中の走者の動き（暴投・盗塁）
//
// useManagedGame.jsx の throwPitch の「ワイルドピッチ/パスボール判定」「盗塁判定」の中身
// （2026-12-04 に中身は動かさず移した）。play は投球の後の局面で、ここで直接書き換える
// （pitchResult.js と同じ）。`Math.random()` を引く順番は前と同じ。
//
// ctx はフックが描画のたびに作る managedCtx（その描画の時点の state の値）。
// pitch は throwPitch.js が作った { result, batter, pitcher, defense }
// （batter・pitcher は足・制球・球速の要約、defense は fieldDefenseOf の守備）。
// ============================================================
import { stealSuccessRate, stealAttemptRate } from '../stealing.js';
import { runnerOf, unearnedAt } from '../baseState.js';

const pushSpecialLog = (setGameLog, description) => {
  setGameLog(prev => {
    const updated = [...prev, { description, isSpecial: true }];
    return updated.length > 50 ? updated.slice(-50) : updated;
  });
};

// ワイルドピッチ/パスボール判定（打席が続いていて、走者が居るとき）
export function rollWildPitch(ctx, play, { result, batter, pitcher, defense }) {
  const { isTopInning, bases, outs, getCurrentPitcher, updatePitcherStats, recordRunsToCurrentPitcher, setGameLog } = ctx;
  if (!(!play.atBatOver && play.outs < 3 && (bases[0] || bases[1] || bases[2]))) return;
  const pitcherControl = pitcher.control / 100;
  const catcherDefense = (defense.catcher?.defense ?? 50) / 100;
  const velocity = result.velocity || pitcher.velocity;

  // 基本発生率（制球力で変動）
  const baseWildPitchRate = (1 - pitcherControl) * 0.025;

  // 球速ボーナス（140km/h以上で影響）
  const velocityFactor = Math.max(0, (velocity - 140) / 100);

  // 捕手守備力で軽減
  const catcherReduction = catcherDefense * 0.5;

  // 最終発生率
  const wildPitchRate = baseWildPitchRate * (1 + velocityFactor) * (1 - catcherReduction);

  if (!(Math.random() < wildPitchRate)) return;
  // ワイルドピッチ発生

  const catcherArm = (defense.catcher?.arm ?? 50) / 100;
  // 刺されるかは走る走者本人の足で決まる（識別できない旧形式は打者で近似）
  const throwoutChance = (at) =>
    Math.max(0, catcherArm * 0.40 - (runnerOf(play.bases[at])?.speed ?? batter.speed) / 100 * 0.20);

  let wpDescription = '💥 ワイルドピッチ！';

  // 三塁→ホーム
  if (play.bases[2]) {
    if (Math.random() < throwoutChance(2)) {
      wpDescription += ' 🛡️ 捕手が三塁ランナーを刺した！';
      play.outs++;
      updatePitcherStats(getCurrentPitcher().id, isTopInning ? 'home' : 'away', { outs: 1 });
    } else {
      isTopInning ? play.score.away++ : play.score.home++;
      recordRunsToCurrentPitcher(1, outs, unearnedAt(play.bases, 2));
      wpDescription += ' ⚡ 三塁ランナーがホームイン';
    }
    play.bases[2] = false;
  }

  // 二塁→三塁
  if (play.bases[1] && play.outs < 3) {
    if (Math.random() < throwoutChance(1)) {
      wpDescription += ' 🛡️ 二塁ランナーを刺した！';
      play.outs++;
      updatePitcherStats(getCurrentPitcher().id, isTopInning ? 'home' : 'away', { outs: 1 });
    } else {
      play.bases[2] = play.bases[1];
      wpDescription += ' ⚡ 二塁ランナーが三塁へ';
    }
    play.bases[1] = false;
  }

  // 一塁→二塁
  if (play.bases[0] && play.outs < 3) {
    if (Math.random() < throwoutChance(0)) {
      wpDescription += ' 🛡️ 一塁ランナーを刺した！';
      play.outs++;
      updatePitcherStats(getCurrentPitcher().id, isTopInning ? 'home' : 'away', { outs: 1 });
    } else {
      play.bases[1] = play.bases[0];
      wpDescription += ' ⚡ 一塁ランナーが二塁へ';
    }
    play.bases[0] = false;
  }

  pushSpecialLog(setGameLog, wpDescription);
}

// 盗塁判定（打席が続いていて、ファウルでなく、一塁か二塁に走者が居るとき）
export function rollSteals(ctx, play, { result, batter, pitcher, defense, doForceSteal }) {
  const { bases } = ctx;
  if (!(!play.atBatOver && play.outs < 3 && result.type !== 'foul' && result.type !== 'foul_2strike' && (bases[0] || bases[1]))) return;
  // 二塁盗塁試行（⚠ 暴投で既に動いた走者は走らないので、投球後の塁でも確かめる）
  if (bases[0] && !bases[1] && play.bases[0] && !play.bases[1]) {
    stealSecond(ctx, play, { batter, pitcher, defense, doForceSteal });
  }

  // 三塁盗塁試行
  if (bases[1] && !bases[2] && play.bases[1] && !play.bases[2] && play.outs < 3) {
    stealThird(ctx, play, { batter, pitcher, defense });
  }
}

function stealSecond(ctx, play, { batter, pitcher, defense, doForceSteal }) {
  const { isTopInning, awayTeam, homeTeam, getCurrentPitcher, updateBatterStats, updatePitcherStats, setGameLog } = ctx;
  // 盗塁の判断・成否は自動シミュレーションと共有する（stealing.js）。
  // 走者の足と盗塁の技術は**一塁走者本人**のもの（baseState.js）。
  // ⚠ 以前は塁が boolean で走者を識別できず、打者の値で近似していた
  //    （俊足の走者でも鈍足の打者の打席では走れなかった）
  const runner1 = runnerOf(play.bases[0]);
  const r1Speed = runner1?.speed ?? batter.speed;
  const r1Steal = runner1?.steal ?? batter.steal;
  const stealRate2 = stealSuccessRate({
    runnerSpeed: r1Speed, runnerSteal: r1Steal,
    catcherArm: defense.catcher?.arm ?? 50, pitcherControl: pitcher.control,
    pitcherThrows: pitcher.throws, toBase: 2,
  });
  // 走るかどうかは自動の試合と同じ決まり（stealing.js。球団の走塁の方針も見る）。
  // ⚠ 以前は「おまかせ」のときだけ別の倍率（aiManager.js）を掛けていた
  let stealAttempt = stealAttemptRate({
    successRate: stealRate2, runnerSteal: r1Steal, outs: play.outs, toBase: 2,
    strategy: (isTopInning ? awayTeam : homeTeam).strategy?.baseRunning || 'normal',
  });

  // 采配: 盗塁指示/エンドランがあれば強制的に試行（成否は走力・肩で決まる）
  if (doForceSteal) { stealAttempt = 1; }

  if (Math.random() < stealAttempt) {
    if (Math.random() < stealRate2) {
      // 盗塁成功（盗塁は走者本人に付ける）
      play.bases[1] = play.bases[0];
      play.bases[0] = false;
      if (runner1) updateBatterStats(runner1.id, runner1.side, { stolenBases: 1 });
      pushSpecialLog(setGameLog, `🏃 盗塁成功！${runner1 ? runner1.name + ' ' : ''}一塁→二塁`);
    } else {
      // 盗塁失敗（盗塁死のアウトも投手の投球回に入る）
      play.bases[0] = false;
      if (runner1) updateBatterStats(runner1.id, runner1.side, { caughtStealing: 1 });
      play.outs++;
      updatePitcherStats(getCurrentPitcher().id, isTopInning ? 'home' : 'away', { outs: 1 });
      pushSpecialLog(setGameLog, '❌ 盗塁失敗、アウト');
    }
  }
}

function stealThird(ctx, play, { batter, pitcher, defense }) {
  const { isTopInning, awayTeam, homeTeam, getCurrentPitcher, updateBatterStats, updatePitcherStats, setGameLog } = ctx;
  // 判断・成否は自動シミュレーションと共有（stealing.js）。三塁は成功しやすいが試行は少ない
  // ⚠ 投球後の塁（play.bases。前の newBases）で見ること。この球で二塁走者が既に動いていれば走らない
  const runner2 = runnerOf(play.bases[1]);
  const r2Speed = runner2?.speed ?? batter.speed;
  const r2Steal = runner2?.steal ?? batter.steal;
  const stealRate3 = stealSuccessRate({
    runnerSpeed: r2Speed, runnerSteal: r2Steal,
    catcherArm: defense.catcher?.arm ?? 50, pitcherControl: pitcher.control,
    pitcherThrows: pitcher.throws, toBase: 3,
  });
  let stealThirdAttempt = stealAttemptRate({
    successRate: stealRate3, runnerSteal: r2Steal, outs: play.outs, toBase: 3,
    strategy: (isTopInning ? awayTeam : homeTeam).strategy?.baseRunning || 'normal',
  });

  if (Math.random() < stealThirdAttempt) {
    if (Math.random() < stealRate3) {
      // 盗塁成功（盗塁は走者本人に付ける）
      play.bases[2] = play.bases[1];
      play.bases[1] = false;
      if (runner2) updateBatterStats(runner2.id, runner2.side, { stolenBases: 1 });
      pushSpecialLog(setGameLog, `🏃 盗塁成功！${runner2 ? runner2.name + ' ' : ''}二塁→三塁`);
    } else {
      // 盗塁失敗（盗塁死のアウトも投手の投球回に入る）
      play.bases[1] = false;
      if (runner2) updateBatterStats(runner2.id, runner2.side, { caughtStealing: 1 });
      play.outs++;
      updatePitcherStats(getCurrentPitcher().id, isTopInning ? 'home' : 'away', { outs: 1 });
      pushSpecialLog(setGameLog, '❌ 盗塁失敗、アウト');
    }
  }
}
