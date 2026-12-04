// 自動の試合の打席の観測（対人版が `observer` を渡した時だけ）。
// ⚠ 通常試合の記録・判定・乱数には触れない（ここは読むだけ）。`observer` が無ければ何もしない
import { teamPitchingSum } from './runScoring.js';

/** 塁の走者を数にする（一塁＝1・二塁＝2・三塁＝4 の和）。対人版の観測だけが使う */
export const basesMask = (bases) => bases.reduce((n, r, i) => (r ? n | (1 << i) : n), 0);

// 打席の頭（代打・継投を決めた後）に呼ぶ。
// 戻り値: observed（打席の記録。観測しないときは null）、observeReplay（1球ごとの経過）、
//         observeSituation（最後の1球の前の場面）、finish（打席の後に `plateAppearance` を送る）
export const watchAtBat = ({ gameState, observer, homeStarter, awayStarter }, { batter, pitcher, catcher, offenseTeam, defenseTeam, scheduledBatterId }) => {
  // 対人版から明示的に指定された時だけ観測する。通常試合の記録・判定・乱数には触れない。
  const observed = observer ? {
    before: { ...batter.gameStats.batting },
    pitcherOuts: pitcher.gameStats.pitching.outs,
    batterId: batter.id, batterName: batter.name, pitcherId: pitcher.id, pitcherName: pitcher.name,
    // 捕手の成績（マスクをかぶった時の投手成績）のため。失点・自責点はこの打席で増えたぶん
    catcherId: catcher?.id ?? null,
    // 打順・守備位置の通算（対人の記録 `slots` が読む）。打者の打順、DH か、守っていた野手（投手は除く）
    order: batter.battingOrder || null,
    ...(batter._isDH ? { dh: true } : {}),
    fielders: defenseTeam.players
      .filter(p => p.battingOrder >= 1 && !p._isDH && p.position && p.position !== 'pitcher')
      .map(p => [p.id, p.position]),
    // ⚠ 球団の投手全員の合計で見る（引き継いだ走者の生還は前の投手に付くので、この打席の失点が漏れる）
    runsBefore: teamPitchingSum(defenseTeam, 'runsAllowed'),
    earnedBefore: teamPitchingSum(defenseTeam, 'earnedRuns'),
    calls: 0, reads: 0,
    offense: offenseTeam.name, defense: defenseTeam.name,
    inning: gameState.inning, pinchHit: batter.id !== scheduledBatterId,
    scoreBefore: { ...gameState.score },
    throws: pitcher.physical?.throws || 'right',
    starter: pitcher.id === (defenseTeam === gameState.homeTeam ? homeStarter?.id : awayStarter?.id),
    pitches: 0, twoStrikes: false, fouls: 0, result: null,
  } : null;
  const observeReplay = (kind, extra = {}) => {
    if (!observer?.replay) return;
    observer.replay({
      kind, inning: gameState.inning, top: gameState.isTopInning,
      outs: gameState.outs, balls: gameState.count.balls, strikes: gameState.count.strikes,
      homeScore: gameState.score.home, awayScore: gameState.score.away,
      batterId: batter.id, pitcherId: pitcher.id, order: batter.battingOrder,
      bases: gameState.bases.map(r => r ? (r.id ?? true) : null),
      stamina: pitcher.currentStamina ?? null,
      pitcherPitches: pitcher.gameStats?.pitching?.pitches || 0,
      homeHits: gameState.homeTeam.players.reduce((n,p) => n + (p.gameStats?.batting?.hits || 0), 0),
      awayHits: gameState.awayTeam.players.reduce((n,p) => n + (p.gameStats?.batting?.hits || 0), 0),
      homeErrors: gameState.homeTeam.players.reduce((n,p) => n + (p.gameStats?.fielding?.errors || 0), 0),
      awayErrors: gameState.awayTeam.players.reduce((n,p) => n + (p.gameStats?.fielding?.errors || 0), 0),
      ...(kind === 'matchup' ? { lineups: Object.fromEntries([offenseTeam, defenseTeam].map(t => [t.name, t.players.filter(p => p.battingOrder > 0).map(p => ({ id: p.id, order: p.battingOrder, position: p.position }))])) } : {}),
      ...extra,
    });
  };
  observeReplay('matchup', { pinchHit: batter.id !== scheduledBatterId });
  const observeSituation = () => {
    if (!observed) return;
    observed.risp = !!(gameState.bases[1] || gameState.bases[2]);
    observed.dpPossible = gameState.outs < 2 && !!gameState.bases[0];
    observed.resultStartOuts = pitcher.gameStats.pitching.outs;
    // 最後の1球の前の得点（その打席の途中に暴投などで入った点を、打者の点と分けるため。
    // オンラインの「回の攻撃」が読む。⚠ 2026-11-20 監査「三振 1点」）
    observed.resultScore = { ...gameState.score };
    // 最後の1球の前の塁（一塁＝1・二塁＝2・三塁＝4 の和）。打席の途中に暴投などで点が入った後の塁
    observed.resultBases = basesMask(gameState.bases);
    // 最後の1球の前のカウント（ボール×10＋ストライク）。オンラインの「動きで見る」が出す。記録するだけ
    observed.resultCount = gameState.count.balls * 10 + gameState.count.strikes;
  };

  const finish = () => {
    if (!observed) return;
    const after = batter.gameStats.batting;
    const delta = Object.fromEntries(['atBats','hits','doubles','triples','homeruns','rbis','walks','hitByPitch','strikeouts','sacrificeBunts','sacrificeFlies'].map(key=>[key,(after[key] || 0)-(observed.before[key] || 0)]));
    // 盗塁死や暴投サヨナラ、球数上限の未完了打席は対戦打席へ加えない。
    const completed = delta.atBats + delta.walks + delta.hitByPitch + delta.sacrificeBunts + delta.sacrificeFlies > 0;
    // endBases: 打席の後の塁（オンラインの打席速報が読む）
    observer.plateAppearance({ ...observed, delta, completed, scoreAfter: { ...gameState.score }, endBases: basesMask(gameState.bases), outs: pitcher.gameStats.pitching.outs - (observed.resultStartOuts ?? pitcher.gameStats.pitching.outs),
      runs: teamPitchingSum(defenseTeam, 'runsAllowed') - observed.runsBefore,
      earnedRuns: teamPitchingSum(defenseTeam, 'earnedRuns') - observed.earnedBefore });
  };

  return { observed, observeReplay, observeSituation, finish };
};
