// 自動の試合の盗塁（走者の走力・盗塁、捕手の肩、投手の制球と左右で判断と成否を決める）
import { getThrowErrorRate } from '../../simulation-logic.js';
import { stealSuccessRate, stealAttemptRate } from '../stealing.js';

// 盗塁判定（AI監督）- 走者の実際の走力を使用
// env: { gameState, getCurrentPitcher, getCurrentCatcher, scoreRun }（`simulateGame` の中の1試合ぶん）
export const attemptStolenBase = ({ gameState, getCurrentPitcher, getCurrentCatcher, scoreRun }, offenseTeam, defenseTeam) => {
  if (offenseTeam.strategy?.baseRunning === 'never') return null;
  const pitcher = getCurrentPitcher(defenseTeam);
  const catcher = getCurrentCatcher(defenseTeam);

  for (let base = 0; base < 2; base++) {
    if (gameState.bases[base] && !gameState.bases[base + 1]) {
      // 塁上の走者オブジェクトから直接走力を取得
      const runner = gameState.bases[base];
      const runnerSpeed = (typeof runner === 'object' && runner?.physical?.speed)
        ? runner.physical.speed
        : offenseTeam.players.filter(p => p.battingOrder > 0 && p.battingOrder <= 9)
            .reduce((sum, p) => sum + (p.physical?.speed || 50), 0) / 9;

      const catcherArm = catcher?.physical?.arm || 50;
      // 盗塁の判断・成否は采配モードと共有する（stealing.js）。
      // 以前は2エンジンが別式で、しかもこちらは盗塁スキル(steal)を見ていなかった
      const runnerSteal = (typeof runner === 'object' && runner?.batting?.steal) ?? 50;
      const successChance = stealSuccessRate({
        runnerSpeed, runnerSteal, catcherArm,
        pitcherControl: pitcher?.pitching?.control || 50,
        pitcherThrows: pitcher?.physical?.throws || 'right',
        toBase: base + 2,
      });
      const attemptRate = stealAttemptRate({
        successRate: successChance, runnerSteal, outs: gameState.outs, toBase: base + 2,
        strategy: offenseTeam.strategy?.baseRunning || 'normal',
      });

      if (Math.random() < attemptRate) {
        if (Math.random() < successChance) {
          const stolenRunner = gameState.bases[base];
          gameState.bases[base] = false;
          gameState.bases[base + 1] = stolenRunner;
          // 盗塁成功を実際の走者の成績に記録
          if (typeof stolenRunner === 'object' && stolenRunner?.gameStats?.batting) {
            stolenRunner.gameStats.batting.stolenBases = (stolenRunner.gameStats.batting.stolenBases || 0) + 1;
          }
          const runnerName = typeof stolenRunner === 'object' ? stolenRunner.name : '走者';
          return { success: true, base };
        } else {
          // 刺すはずの送球が乱れると走者は生き、さらに次の塁まで進む（捕手の失策）。
          // 送り手＝捕手の肩、受け手＝二塁/三塁カバーの守備で判定する。
          const coverPos = base === 0 ? 'second' : 'third';
          const cover = defenseTeam.players.find(p => p.position === coverPos && p.battingOrder >= 1 && !p._isDH);
          const throwErr = getThrowErrorRate(catcherArm, cover?.fielding?.defense ?? 60, 0.4);
          if (Math.random() < throwErr) {
            const runnerObj = gameState.bases[base];
            gameState.bases[base] = false;
            // 悪送球で1つ余分に進む。⚠ 先の塁が埋まっていたら盗んだ塁で止まる
            //    （以前は三塁走者を上書きして消していた）
            const dest = (base + 2 <= 2 && gameState.bases[base + 2]) ? base + 1 : base + 2;
            if (dest <= 2) {
              gameState.bases[dest] = runnerObj;
            } else {
              // 生還（失策絡みなので非自責）
              if (runnerObj && typeof runnerObj === 'object') runnerObj._reachedOnError = true;
              scoreRun(getCurrentPitcher(defenseTeam), 1, runnerObj);
            }
            if (catcher?.gameStats?.fielding) {
              catcher.gameStats.fielding.errors++;
              catcher.gameStats.fielding.chances++;
            }
            return { success: true, base, throwError: true };
          }
          gameState.bases[base] = false;
          gameState.outs++;
          // ⚠ 盗塁死のアウトも投手の投球回に入る（以前は抜けていて、投球回が試合で26や23になった）
          if (pitcher?.gameStats?.pitching) pitcher.gameStats.pitching.outs++;
          // 盗塁死を走者の成績に記録する（従来は記録されておらず成功率が常に100%だった）
          if (typeof runner === 'object' && runner?.gameStats?.batting) {
            runner.gameStats.batting.caughtStealing = (runner.gameStats.batting.caughtStealing || 0) + 1;
          }
          // 盗塁刺は捕手の補殺＋塁のカバーの刺殺
          if (catcher?.gameStats?.fielding) {
            catcher.gameStats.fielding.chances++;
            catcher.gameStats.fielding.assists = (catcher.gameStats.fielding.assists || 0) + 1;
          }
          if (cover?.gameStats?.fielding) cover.gameStats.fielding.chances++;
          return { success: false, base };
        }
      }
    }
  }
  return null;
};
