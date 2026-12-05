// ============================================================
// 采配の試合: 1球のあとの3アウト（回の得点の記録・試合終了・攻守交代）とサヨナラ
//
// useManagedGame.jsx の throwPitch の「if (newOuts === 3)」「サヨナラ勝ち判定」の中身
// （2026-12-04 に中身は動かさず移した）。play は投球の後の局面で、ここで直接書き換える。
// ⚠ バント（bunt.js）の3アウトは書き方が違う（>= 3・判定の並び）ので、ここへはまとめていない。
//
// ctx はフックが描画のたびに作る managedCtx（その描画の時点の state の値）。
// ============================================================
import { noteHalfInningEnd } from '../managedTactics.js';

// 3アウトになったら、回の得点を記録して試合終了か攻守交代にする。3アウトで回を終えたら true
export function endHalfInningAfterPitch(ctx, play) {
  const {
    inning, isTopInning, inningScores, extraInningScores, homeTeam, awayTeam, maxExtraInnings,
    tacticsMemoryRef, setInningScores, setExtraInningScores, setGameOver, setLastResult,
    setIsTopInning, setInning, resetEarnedRunTracking,
  } = ctx;
  if (play.outs !== 3) return false;
  play.outs = 0;
  play.bases = [false, false, false];
  // 打席の途中の3アウト（盗塁死・牽制死など）でもカウントは0-0に戻す。打者は次の回の先頭に残る。
  // ⚠ 戻さないと次の回が前のカウントで始まり、0-0 でだけ走る CPU の采配（継投・守備固め）も飛んでいた
  play.count = { balls: 0, strikes: 0 };

  // 半イニングの後のスタミナ回復（+3）・継投・守備固めは次の球の前に CPU の采配で行う
  noteHalfInningEnd(tacticsMemoryRef.current);

  // イニングの得点を記録
  const currentInn = inning - 1; // 0-indexed
  if (inning <= 9) {
    // 9回まで
    if (isTopInning) {
      const prevTotal = inningScores.away.slice(0, currentInn).filter(x => x !== null).reduce((a, b) => a + b, 0);
      const awayInningRuns = play.score.away - prevTotal;
      setInningScores(prev => {
        const newAway = [...prev.away];
        newAway[currentInn] = awayInningRuns;
        return { ...prev, away: newAway };
      });
    } else {
      const prevTotal = inningScores.home.slice(0, currentInn).filter(x => x !== null).reduce((a, b) => a + b, 0);
      const homeInningRuns = play.score.home - prevTotal;
      setInningScores(prev => {
        const newHome = [...prev.home];
        newHome[currentInn] = homeInningRuns;
        return { ...prev, home: newHome };
      });
    }
  } else {
    // 延長（10回以降）
    const extraInn = inning - 10; // 0-indexed for extra innings
    if (isTopInning) {
      const prevRegular = inningScores.away.filter(x => x !== null).reduce((a, b) => a + b, 0);
      const prevExtra = extraInningScores.away.reduce((a, b) => a + b, 0);
      const awayInningRuns = play.score.away - prevRegular - prevExtra;
      setExtraInningScores(prev => {
        const newAway = [...prev.away];
        newAway[extraInn] = awayInningRuns;
        return { ...prev, away: newAway };
      });
    } else {
      const prevRegular = inningScores.home.filter(x => x !== null).reduce((a, b) => a + b, 0);
      const prevExtra = extraInningScores.home.reduce((a, b) => a + b, 0);
      const homeInningRuns = play.score.home - prevRegular - prevExtra;
      setExtraInningScores(prev => {
        const newHome = [...prev.home];
        newHome[extraInn] = homeInningRuns;
        return { ...prev, home: newHome };
      });
    }
  }

  // 試合終了判定（3アウト時）
  if (inning >= 9 && isTopInning && play.score.home > play.score.away) {
    // 9回表終了時、ホームがリードしていれば試合終了（9回裏不要）
    setGameOver(true);
    setLastResult({ description: `試合終了！ ${homeTeam.name} の勝利！` });
  } else if (inning >= 9 && !isTopInning && play.score.home !== play.score.away) {
    // 9回裏以降で決着（3アウトで終了）
    setGameOver(true);
    setLastResult({ description: `試合終了！ ${play.score.home > play.score.away ? homeTeam.name : awayTeam.name} の勝利！` });
  } else if (inning >= maxExtraInnings && !isTopInning) {
    // 延長最大回数で引き分け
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
  return true;
}

// サヨナラ勝ち判定（9回裏以降、ホームが得点してリードした瞬間）
// ⚠ 同じ1球で3アウトになったときは呼ばない（throwPitch.js）。3アウトの側が回の得点と試合終了を
//    もう済ませていて、ここも通ると結果の文がサヨナラで上書きされていた（バントの bunt.js と同じ並び）
export function checkWalkOffAfterPitch(ctx, play) {
  const {
    inning, isTopInning, gameOver, inningScores, extraInningScores, homeTeam,
    setInningScores, setExtraInningScores, setGameOver, setLastResult,
  } = ctx;
  if (!(inning >= 9 && !isTopInning && play.score.home > play.score.away && !gameOver)) return;
  // 延長の場合は得点を記録
  if (inning > 9) {
    const extraInn = inning - 10;
    const prevRegular = inningScores.home.filter(x => x !== null).reduce((a, b) => a + b, 0);
    const prevExtra = extraInningScores.home.reduce((a, b) => a + b, 0);
    const homeInningRuns = play.score.home - prevRegular - prevExtra;
    setExtraInningScores(prev => {
      const newHome = [...prev.home];
      newHome[extraInn] = homeInningRuns;
      return { ...prev, home: newHome };
    });
  } else {
    // 9回裏サヨナラ
    const prevTotal = inningScores.home.slice(0, 8).filter(x => x !== null).reduce((a, b) => a + b, 0);
    const homeInningRuns = play.score.home - prevTotal;
    setInningScores(prev => {
      const newHome = [...prev.home];
      newHome[8] = homeInningRuns;
      return { ...prev, home: newHome };
    });
  }
  setGameOver(true);
  setLastResult({ description: `サヨナラ勝ち！ ${homeTeam.name} の勝利！` });
}
