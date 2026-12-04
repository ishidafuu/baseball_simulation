// 自動の試合の得点の付け方: 走者の生還・失点と自責点・押し出し・バント安打の進塁。
// `createRunScoring(gameState)` が1試合ぶんを作る（`gameState` は `pregame.js` の `createAutoGameState` の形）
import { forceAdvance } from '../baseState.js';

/** 球団の投手（登板した全員）の、その試合の投球成績の合計（観測の「この打席の失点」） */
export const teamPitchingSum = (team, key) =>
  team.players.reduce((n, p) => n + (p.gameStats?.pitching?.[key] || 0), 0);

export const createRunScoring = (gameState) => {
  /** 走者の失点を付ける投手（走者を出した投手。分からなければ `fallback`＝マウンドの投手） */
  //    ⚠ 投手は id で持つ（走者は選手そのものなので、投手の参照を持たせると選手の写しに投手まで入る）
  const chargedPitcherOf = (runner, fallback) => {
    const id = runner && typeof runner === 'object' ? runner._chargedToId : null;
    if (id == null || id === fallback?.id) return fallback;
    const defense = gameState.isTopInning ? gameState.homeTeam : gameState.awayTeam;
    const found = defense?.players?.find(p => p.id === id);
    return found?.gameStats?.pitching ? found : fallback;
  };
  // 得点を投手の自責点に計上する（失点は呼び出し側で別途加算済み）。
  //   非自責となるのは
  //     (a) 失策で出塁した走者が生還した分
  //     (b) 失策が無ければ既に3アウトだった後の得点（そのイニングは以降すべて非自責）
  const creditRuns = (pitcher, runsScored, unearnedRunsScored = 0) => {
    if (!pitcher || runsScored <= 0) return;
    const ps = pitcher.gameStats.pitching;
    const inningOver = (gameState.outs + (gameState.inningErrorOuts || 0)) >= 3;
    const earned = inningOver ? 0 : Math.max(0, runsScored - (unearnedRunsScored || 0));
    ps.earnedRuns = (ps.earnedRuns || 0) + earned;
  };

  // 走者1人の生還: 攻撃側の得点・投手の失点・自責の内訳（`unearned` が 1 なら非自責）。
  // 打点は付かない場面（暴投・捕逸など）があるので呼ぶ側で足す。
  // ⚠ 1人ずつの生還はここを通す（以前は同じ4行が7か所に写してあった）。複数人の生還（安打）は打席の終わりでまとめて足す
  // ⚠ 失点・自責は**その走者を出した投手**に付ける（`runner._chargedToId`。打席の頭で付ける）。
  //    以前はいつもマウンドの投手に付け、引き継いだ走者の生還が救援投手の失点になっていた（2026-11-24 監査）
  const scoreRun = (pitcher, unearned, runner = null) => {
    if (gameState.isTopInning) gameState.score.away++;
    else gameState.score.home++;
    const charged = chargedPitcherOf(runner, pitcher);
    if (!charged?.gameStats?.pitching) return;
    charged.gameStats.pitching.runsAllowed++;
    creditRuns(charged, 1, unearned);
  };

  // 四球・死球の押し出し（`baseState.forceAdvance`。詰まっている走者だけが1つ進む）。
  // 満塁なら三塁走者が生還し、失点と打点が付く（押し出しも打点）。失策で出た走者
  // （`_reachedOnError`）の生還は非自責。塁の配列は入れ替えず中身を書き換える。
  // 戻り値は生還した人数
  const forceAdvanceOnWalk = (batter, pitcher) => {
    const { bases, scored } = forceAdvance(gameState.bases, batter);
    for (const runner of scored) {
      scoreRun(pitcher, runner?._reachedOnError ? 1 : 0, runner);
      batter.gameStats.batting.rbis++;
    }
    for (let i = 0; i < 3; i++) gameState.bases[i] = bases[i];
    return scored.length;
  };

  // バント安打の走者の進め方。⚠ 以前は `bases[2]=bases[1]` の後に二塁を空けておらず、
  //    同じ走者が二・三塁の両方に残っていた（600試合で26件）。
  //    一塁走者は押し出されて二塁へ、二塁走者は一塁が空いていても三塁へ進む（送りバントの形）。
  const advanceOnBuntHit = (batter, pitcher) => {
    pitcher.gameStats.pitching.hits = (pitcher.gameStats.pitching.hits || 0) + 1;
    const b = gameState.bases;
    if (b[0]) {
      if (b[1]) {
        if (b[2]) {   // 満塁の押し出し
          batter.gameStats.batting.rbis++;
          scoreRun(pitcher, b[2]?._reachedOnError ? 1 : 0, b[2]);
        }
        b[2] = b[1];
      }
      b[1] = b[0];
    } else if (b[1] && !b[2]) {
      b[2] = b[1];
      b[1] = false;
    }
    b[0] = batter;
  };

  return { chargedPitcherOf, creditRuns, scoreRun, forceAdvanceOnWalk, advanceOnBuntHit };
};
