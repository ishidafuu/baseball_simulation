import { observeDecisionLog, decisionsFromResult, recordDecisions } from './pitcherDecisions.js';
import { TEAMS_DATA, LEAGUE_SETTINGS, normalizeMaxExtraInnings } from '../teams-data.js';
import { adjustGrowthModifier, applyFatigueGrowthPenalty, isPitcherPlayer, addFatigue } from '../utils/constants.js';
import { lineupConditionMod, batterFatiguePenalty } from './condition.js';
import { getPositionFitness } from '../utils/physics.js';
import { getTeamStaffBonus } from '../corporate/staffData.js';
import { withSeededRandom } from './rng.js';
import { fieldDefenseOf } from './pitchEngine.js';
import { createCpuTactics } from './cpuTactics.js';
import { bestFieldAssignment, applyBattingOrderEntries } from './lineup.js';
// 試合の場面ごとの中身（開始前・打席・盗塁・バント・得点の付け方・観測）は autoSim/ に分けてある
import { PITCHER_REST_FATIGUE_THRESHOLD, selectStarterFromRotation, createAutoGameState } from './autoSim/pregame.js';
import { createRunScoring } from './autoSim/runScoring.js';
import { createAtBat } from './autoSim/atBat.js';

// CPU の打順作りで、守備の適性がこれ未満の守備に就けるときの減点の境（オンラインの代役の下限と同じ値）
const AI_LINEUP_MIN_FITNESS = 60;

// AI監督がスタメンを自動生成する機能（エクスポート）
// 毎試合呼ばれ、ローテーション・疲労を考慮して合理的なラインナップを組む。
// 返り値は今日の先発投手（`teamData.players` の中の人。選べなければ undefined）
export const generateAILineup = (teamData, teamName) => {
  const players = teamData.players || [];
  if (players.length === 0) {
    return;
  }

  // 全員の打順をリセット
  // ⚠ **DH の印（`_isDH`）も一緒に外す**。下で印を付け直すのは打順に入る人だけなので、
  //    前の打順の DH が控えに回ると印が残り、守備固めで入ると印付きのまま守備位置を受け取って
  //    「DH が2人・その守備位置が空」になっていた（守備の検索は `!p._isDH` で探す）
  players.forEach(p => { p.battingOrder = 0; delete p._isDH; delete p._neverFielded; });

  // 先発投手を先に決定（二刀流選手のフィールド配置に影響するため）
  const rotation = teamData.pitchingRotation;
  const allPitchers = players.filter(p => isPitcherPlayer(p) && p.isActive !== false);
  let starter = null;

  if (rotation?.starters?.length > 0) {
    const index = rotation.currentStarterIndex || 0;

    if (rotation._userSelectedStarter) {
      // ユーザーが簡易スタメンで指定した先発を優先（疲労チェックなし）
      const starterId = rotation.starters[index];
      const candidate = allPitchers.find(p => p.id === starterId);
      if (candidate) {
        starter = candidate;
        if (TEAMS_DATA[teamName]?.pitchingRotation) {
          TEAMS_DATA[teamName].pitchingRotation.currentStarterIndex =
            (index + 1) % rotation.starters.length;
        }
      }
    }

    if (!starter) {
      for (let i = 0; i < rotation.starters.length; i++) {
        const candidateIdx = (index + i) % rotation.starters.length;
        const candidateId = rotation.starters[candidateIdx];
        const candidate = allPitchers.find(p => p.id === candidateId);
        if (candidate && (candidate.fatigue || 0) < PITCHER_REST_FATIGUE_THRESHOLD) {
          starter = candidate;
          if (TEAMS_DATA[teamName]?.pitchingRotation) {
            // index+1 でローテを進める（candidateIdx+1 だとwrap時に同じ位置に戻るバグを防ぐ）
            TEAMS_DATA[teamName].pitchingRotation.currentStarterIndex =
              (index + 1) % rotation.starters.length;
          }
          break;
        }
      }
    }
  }

  if (!starter) {
    const availablePitchers = allPitchers.filter(p => (p.fatigue || 0) < PITCHER_REST_FATIGUE_THRESHOLD);
    if (availablePitchers.length > 0) {
      availablePitchers.sort((a, b) => {
        const staminaA = a.pitching?.stamina || 100;
        const staminaB = b.pitching?.stamina || 100;
        if (staminaA !== staminaB) return staminaB - staminaA;
        return (a.fatigue || 0) - (b.fatigue || 0);
      });
      starter = availablePitchers[0];
    } else {
      allPitchers.sort((a, b) => (a.fatigue || 0) - (b.fatigue || 0));
      starter = allPitchers[0];
    }
  }

  const useDH = LEAGUE_SETTINGS.useDH;

  if (starter) {
    starter.battingOrder = useDH ? 0 : 9;
    starter.position = 'pitcher';
  }

  // 野手を取得（投手登録の二刀流は今日の先発でなければ野手として起用）
  const fieldPlayers = players.filter(p => {
    if (starter && p.id === starter.id) return false;
    if (p.isTwoWay) return true;
    return !isPitcherPlayer(p);
  });

  // コンディション・疲労による実効打撃力の計算
  const getEffectiveBatting = (p) => {
    const condMod = lineupConditionMod(p.condition);
    const fatiguePenalty = batterFatiguePenalty(p.fatigue);
    const meet = (p.batting?.meet || 50) + condMod - fatiguePenalty;
    const power = (p.batting?.power || 50) + condMod - fatiguePenalty;
    return { meet, power, condMod, fatiguePenalty };
  };

  // ポジションごとに最適な選手を選ぶ（守備適性+打撃力+調子+疲労の総合判断）
  // ⚠ **8つの守備をまとめて決める**（`bestFieldAssignment`）。以前は遊撃→二塁→中堅→捕手…と
  //    1か所ずつ一番の人を取っていたので、遊撃も守れる捕手が遊撃に取られて捕手に外野手が入る、
  //    疲れたレギュラーの代わりに捕手が二塁に入る、のように後ろの守備ほど穴になっていた。
  //    1人ずつの点（下の `score`）は前と同じで、合計がいちばん高い組を選ぶ。
  //    適性60未満の守備には足りない分を引く（ほかに組みようがあれば穴を作らない）
  const lineup = [];
  const usedPlayers = new Set();
  // 疲労41以上から段階的に成長ペナルティ(-0.01/-0.02/-0.03)が発生するため休養を促す。
  // fatiguePenalty = 疲労²/1200 なので 疲労41→1, 61→3, 81→5 に対応する
  const fatigueMalus = (fp) => (fp >= 5 ? -50 : fp >= 3 ? -25 : fp >= 1 ? -8 : 0);
  const score = (p, pos) => {
    const fit = getPositionFitness(p, pos);
    const eff = getEffectiveBatting(p);
    return fit * 0.6 + (eff.meet + eff.power) * 0.4 + fatigueMalus(eff.fatiguePenalty)
      - Math.max(0, AI_LINEUP_MIN_FITNESS - fit) * 2;
  };
  const priorityPositions = ['short', 'second', 'center', 'catcher', 'third', 'first', 'left', 'right'];
  const plan = bestFieldAssignment([], fieldPlayers, priorityPositions, score);
  if (plan) {
    for (const pos of priorityPositions) {
      const selected = fieldPlayers.find(p => plan.assign.get(p.id) === pos);
      lineup.push({ player: selected, position: pos });
      usedPlayers.add(selected.id);
    }
  } else {
    // 野手が8人に満たない（埋められない）ときは、前と同じく1か所ずつ取る
    priorityPositions.forEach(pos => {
      const available = fieldPlayers.filter(p => !usedPlayers.has(p.id));
      if (available.length === 0) return;
      available.sort((a, b) => score(b, pos) - score(a, pos));
      const selected = available[0];
      lineup.push({ player: selected, position: pos });
      usedPlayers.add(selected.id);
    });
  }

  // DH制: 打撃専門のDHをベンチから選出
  if (useDH) {
    const dhCandidates = fieldPlayers.filter(p => !usedPlayers.has(p.id));
    if (dhCandidates.length > 0) {
      dhCandidates.sort((a, b) => {
        const aEff = getEffectiveBatting(a);
        const bEff = getEffectiveBatting(b);
        return (bEff.meet + bEff.power) - (aEff.meet + aEff.power);
      });
      lineup.push({ player: dhCandidates[0], position: 'dh' });
      usedPlayers.add(dhCandidates[0].id);
    }
  }

  // 打順を決定
  const battingOrder = [];
  const remaining = [...lineup];
  const maxBattingOrder = useDH ? 9 : 8;

  // 1番: 出塁率重視（ミート+選球眼+足）※調子・疲労込み
  remaining.sort((a, b) => {
    const aEff = getEffectiveBatting(a.player);
    const bEff = getEffectiveBatting(b.player);
    const aVal = aEff.meet * 0.4 + (a.player.batting?.eye || 50) * 0.3 + (a.player.physical?.speed || 50) * 0.3;
    const bVal = bEff.meet * 0.4 + (b.player.batting?.eye || 50) * 0.3 + (b.player.physical?.speed || 50) * 0.3;
    return bVal - aVal;
  });
  if (remaining.length > 0) battingOrder.push({ ...remaining.shift(), battingOrder: 1 });

  // 2番: ミート重視
  remaining.sort((a, b) => {
    const aEff = getEffectiveBatting(a.player);
    const bEff = getEffectiveBatting(b.player);
    const aVal = aEff.meet * 0.5 + (a.player.batting?.eye || 50) * 0.3 + (a.player.physical?.speed || 50) * 0.2;
    const bVal = bEff.meet * 0.5 + (b.player.batting?.eye || 50) * 0.3 + (b.player.physical?.speed || 50) * 0.2;
    return bVal - aVal;
  });
  if (remaining.length > 0) battingOrder.push({ ...remaining.shift(), battingOrder: 2 });

  // 3番: 総合力
  remaining.sort((a, b) => {
    const aEff = getEffectiveBatting(a.player);
    const bEff = getEffectiveBatting(b.player);
    return (bEff.meet * 0.5 + bEff.power * 0.5) - (aEff.meet * 0.5 + aEff.power * 0.5);
  });
  if (remaining.length > 0) battingOrder.push({ ...remaining.shift(), battingOrder: 3 });

  // 4番: パワー最重視
  remaining.sort((a, b) => getEffectiveBatting(b.player).power - getEffectiveBatting(a.player).power);
  if (remaining.length > 0) battingOrder.push({ ...remaining.shift(), battingOrder: 4 });

  // 5番: パワー2番手
  remaining.sort((a, b) => getEffectiveBatting(b.player).power - getEffectiveBatting(a.player).power);
  if (remaining.length > 0) battingOrder.push({ ...remaining.shift(), battingOrder: 5 });

  // 6-最終番: 残りを総合打力順
  remaining.sort((a, b) => {
    const aEff = getEffectiveBatting(a.player);
    const bEff = getEffectiveBatting(b.player);
    return (bEff.meet + bEff.power) - (aEff.meet + aEff.power);
  });
  let nextOrder = 6;
  while (remaining.length > 0 && nextOrder <= maxBattingOrder) {
    battingOrder.push({ ...remaining.shift(), battingOrder: nextOrder++ });
  }

  // 打順を選手に適用（DHは打順のみ設定し、選手の守備ポジションは変更しない）
  applyBattingOrderEntries(teamData.players, battingOrder.map(entry => ({
    playerId: entry.player.id, battingOrder: entry.battingOrder, position: entry.position,
  })));

  // 今日の先発（DH制では打順に入らないので、呼ぶ側はこれで先発を知る。`gameSetup.js`）
  return starter;
};

// ユーザーチームに推奨スタメンを設定
export const setRecommendedLineup = (teamData, teamName) => {
  // AI同様の最適配置を作成し、lineupSettingsに保存
  const players = teamData.players || [];
  if (players.length === 0) return;

  // generateAILineupはcurrentStarterIndexを進めてしまうので保存・復元
  const savedIndex = TEAMS_DATA[teamName]?.pitchingRotation?.currentStarterIndex || 0;

  // 一旦AIロジックでスタメンを組む
  generateAILineup(teamData, teamName);

  if (TEAMS_DATA[teamName]?.pitchingRotation) {
    TEAMS_DATA[teamName].pitchingRotation.currentStarterIndex = savedIndex;
  }

  // 結果をlineupSettingsに保存
  if (!teamData.lineupSettings) {
    teamData.lineupSettings = { battingOrder: [], benchPlayers: [], substitutionRules: { pinchHitter: [], pinchRunner: [] } };
  }

  const starters = players.filter(p => p.battingOrder > 0 && p.battingOrder <= 9);
  // ⚠ DH は守備位置ではなく `_isDH` の印で持つ（position は本来の守備位置のまま）。
  //    打順の保存には「dh」で書くこと。本来の位置で書くと同じ守備位置が2人になり、
  //    日付進行の補完（`ensureCompleteLineup`）が重なった人を空いた位置へ順に回して、
  //    左翼手が捕手・捕手が一塁…と守備が連鎖してずれていた（独立リーグの開幕で見つかった）
  teamData.lineupSettings.battingOrder = starters.map(p => ({
    playerId: p.id,
    battingOrder: p.battingOrder,
    position: p._isDH ? 'dh' : p.position
  }));

};

/**
 * 1試合に出た打者の経験を積む（出場1 + 打数/3、ポジション別・打順別の出場数）。
 * ⚠ **自動試合（`updatePlayerSeasonStats`）と采配試合（`gameSetup` の
 *    `updateManagedGameStats`）で共有する**。以前は自動試合にしか無く、采配した試合では
 *    経験値が一切増えなかった（キャンプの覚醒率・ポジション別の伸びが采配するほど損）。
 * ⚠ **DH はポジションの経験に数えない**（DH は守備位置ではなく `_isDH` の印。position は
 *    本来の守備位置のままなので、以前は守っていない位置の経験として積まれていた）。
 *    打順の経験と経験値は DH でも積む。
 * @param {Object} playerData - TEAMS_DATA の選手（書き込む先）
 * @param {Object} gamePlayer - 試合中の選手（position・battingOrder・_isDH を読む）
 * @param {number} atBats - この試合の打数
 */
export function accrueBatterExperience(playerData, gamePlayer, atBats) {
  playerData.experience = (playerData.experience || 0) + 1 + Math.floor((atBats || 0) / 3);

  if (!playerData.positionExperience) playerData.positionExperience = {};
  if (!gamePlayer._isDH && !gamePlayer._neverFielded) {
    const pos = gamePlayer.position || 'unknown';
    playerData.positionExperience[pos] = (playerData.positionExperience[pos] || 0) + 1;
  }

  if (!playerData.battingOrderExperience) playerData.battingOrderExperience = {};
  const bo = gamePlayer.battingOrder || 0;
  if (bo >= 1 && bo <= 9) {
    playerData.battingOrderExperience[bo] = (playerData.battingOrderExperience[bo] || 0) + 1;
  }
}

/** 1試合に登板した投手の経験値（登板1 + 投球回）。自動試合と采配試合で共有する */
export function accruePitcherExperience(playerData, outs) {
  playerData.experience = (playerData.experience || 0) + 1 + Math.floor((outs || 0) / 3);
}

/**
 * 1試合の成績をシーズン成績（TEAMS_DATA の選手）へ書き戻す。自動の試合と采配の試合で共用する正本。
 * ⚠ 以前は采配の試合（gameSetup.js）に写しがあり、疲労と成長の補正の順番や犠飛の扱いが
 *    少しずつ違っていた（2026-11-24 に自動の側へそろえた）。
 * 出場の印（_playedToday）・打撃・投手・守備の集計、疲労、成長の補正、経験値、QS まで行う。
 * 勝敗・セーブ・ホールドは別（recordDecisions）。
 *
 * @param {object} playerData TEAMS_DATA の選手（書き込む先）
 * @param {object} teamData TEAMS_DATA の球団（投手の役割を読む）
 * @param {object} player 試合の中の選手（position・battingOrder・_isDH を読む）
 * @param {object} game その試合の成績 { batting, pitching, fielding, wasStarter }
 *   batting: atBats・hits・doubles…（自動の gameStats.batting の形）
 *   pitching: outs・pitches・runsAllowed…（自動の gameStats.pitching の形）
 *   fielding: chances（失策を含む）・errors・assists
 *   wasStarter: この試合の先発だったか
 */
export function writeBackGameStats(playerData, teamData, player, { batting = {}, pitching = {}, fielding = null, wasStarter = false }) {
  // seasonStats が未初期化の場合（新加入選手など）に安全に初期化
  if (!playerData.seasonStats) playerData.seasonStats = { batting: {}, pitching: {} };
  if (!playerData.seasonStats.batting) playerData.seasonStats.batting = {};
  if (!playerData.seasonStats.pitching) playerData.seasonStats.pitching = {};

  // 出場した選手はその日の疲労回復を行わない（recoverAllPitcherFatigueでスキップ）。
  // 打席・登板が無くても、打順を持っていれば途中出場（代走・守備固め）とみなす。
  {
    const gb = batting;
    const gp = pitching;
    const appeared = (gb.atBats || 0) > 0 || (gb.walks || 0) > 0 || (gb.hitByPitch || 0) > 0
      || (gb.sacrificeFlies || 0) > 0
      || (gp.outs || 0) > 0 || (gp.pitches || 0) > 0
      || (player.battingOrder || 0) > 0;
    if (appeared) playerData._playedToday = true;
  }

  // 打撃成績の集計
  // ⚠ 条件を atBats>0 だけにすると「0打数2四球」の試合の四球・死球が
  //    シーズン成績から丸ごと落ちる（実測で死球が9%欠けていた）
  if ((batting.atBats || 0) > 0
      || (batting.walks || 0) > 0
      || (batting.hitByPitch || 0) > 0
      || (batting.sacrificeBunts || 0) > 0     // 犠打だけの試合も出場
      || (batting.sacrificeFlies || 0) > 0) {  // 犠飛だけの試合も
    const b = batting;
    const season = playerData.seasonStats.batting;

    season.games = (season.games || 0) + 1;
    season.atBats = (season.atBats || 0) + (b.atBats || 0);
    season.hits = (season.hits || 0) + (b.hits || 0);
    season.doubles = (season.doubles || 0) + (b.doubles || 0);
    season.triples = (season.triples || 0) + (b.triples || 0);
    season.homeruns = (season.homeruns || 0) + (b.homeruns || 0);
    season.rbis = (season.rbis || 0) + (b.rbis || 0);
    season.walks = (season.walks || 0) + (b.walks || 0);
    season.hitByPitch = (season.hitByPitch || 0) + (b.hitByPitch || 0);
    season.strikeouts = (season.strikeouts || 0) + (b.strikeouts || 0);
    season.stolenBases = (season.stolenBases || 0) + (b.stolenBases || 0);
    season.caughtStealing = (season.caughtStealing || 0) + (b.caughtStealing || 0);
    season.sacrificeBunts = (season.sacrificeBunts || 0) + (b.sacrificeBunts || 0);
    // 犠飛は打った選手にだけ項目を足す（保存を膨らませない。読む側は無ければ 0）
    if (b.sacrificeFlies) season.sacrificeFlies = (season.sacrificeFlies || 0) + b.sacrificeFlies;

    // 経験値・ポジション別・打順別の経験（采配試合と共有）
    accrueBatterExperience(playerData, player, b.atBats || 0);

    // 野手疲労蓄積: スタメン出場(3打席以上)のみ疲労が溜まる
    // 代打(1-2打席)や守備固めは疲労の蓄積なし（ただし回復もしない）
    // 基礎疲労 7〜15（体力100→7, 体力1→15）。オンラインは別の式（`withFielderGameFatigue`）
    const baseFatigue = fielderGameFatigue(playerData.physical?.bodyStamina || 50, b);
    if (baseFatigue > 0) addFatigue(playerData, baseFatigue);
    // 死球の疲労は打席数に関わらず乗る（代打の1打席で当たっても痛い）
    if (b.hbpFatigue) addFatigue(playerData, b.hbpFatigue);

    // 成長率変動: 10試合出場ごとに+0.01
    // 摩耗ペナルティはスタメン出場(3打席以上)時のみ、疲労度に応じて段階的に適用
    // （代打・代走・守備固めではペナルティ無し）
    applyFatigueGrowthPenalty(playerData, (b.atBats || 0) >= 3);
    if (season.games % 10 === 0) adjustGrowthModifier(playerData, 0.01);
  }

  // 投手成績の集計
  // ⚠ **アウトを1つも取れなかった登板も数える**（采配試合の `gameSetup` と同じ条件）。
  //    以前は `outs > 0` だけで、打者に投げて1死も取れずに降りた投手の
  //    失点・被安打・四球・登板数・疲労がまるごと消えていた（防御率が良く見える）。
  if ((pitching.outs || 0) > 0 || (pitching.pitches || 0) > 0) {
    const p = pitching;
    const season = playerData.seasonStats.pitching;

    season.games = (season.games || 0) + 1;
    season.inningsPitched = (season.inningsPitched || 0) + (p.outs || 0);
    season.runsAllowed = (season.runsAllowed || 0) + (p.runsAllowed || 0);
    // 自責点は試合中に失策を考慮して積算済み（p.earnedRuns）。
    // 万一未設定なら失点で代替する（旧セーブ・想定外経路の保険）。
    season.earnedRuns = (season.earnedRuns || 0) + (p.earnedRuns ?? p.runsAllowed ?? 0);
    season.hits = (season.hits || 0) + (p.hits || 0);
    season.homeruns = (season.homeruns || 0) + (p.homeruns || 0);
    season.strikeouts = (season.strikeouts || 0) + (p.strikeouts || 0);
    season.walks = (season.walks || 0) + (p.walks || 0);
    season.hitBatters = (season.hitBatters || 0) + (p.hitBatters || 0);
    season.pitches = (season.pitches || 0) + (p.pitches || 0);
    season.wildPitches = (season.wildPitches || 0) + (p.wildPitches || 0);

    // 成長率変動: 摩耗ペナルティは10球以上投げた登板のみ、疲労度に応じて段階的に適用
    // （10球以下のワンポイント起用ではペナルティ無し）
    applyFatigueGrowthPenalty(playerData, (p.pitches || 0) >= 10);

    // 投手疲労蓄積: bodyStaminaが高いほど疲労が溜まりにくい
    // 先発かどうかはリリーフリストに含まれないかで判定（投球回数ではなく登板種別）
    // ショートスターターも先発登板扱いにしてリリーフより多く疲労が溜まる
    const bodyStamina = playerData.physical?.bodyStamina || 50;
    const staminaBonus = (bodyStamina / 100) * 1.5;
    const baseDivisor = wasStarter ? 1.5 : 3;
    const pitchFatigue = Math.floor((p.pitches || 0) / (baseDivisor + staminaBonus));
    // startBonusは先発として1イニング以上投げた場合のみ付与（短命降板でもペナルティがつかないよう）
    const startBonus = (wasStarter && (p.outs || 0) >= 3) ? 30 : 0;
    const fatigueGain = wasStarter ? pitchFatigue + startBonus : Math.max(11, pitchFatigue);
    addFatigue(playerData, fatigueGain);

    // 成長率変動: 先発はイニング数ベース、リリーフは登板数ベース
    if (wasStarter) {
      // 先発: 15イニング(45アウト)ごとに+0.01
      const prevTotalOuts = season.inningsPitched - (p.outs || 0);
      if (Math.floor(season.inningsPitched / 45) > Math.floor(prevTotalOuts / 45)) {
        adjustGrowthModifier(playerData, 0.01);
      }
    } else {
      // リリーフ: 登板数ベース（守護神/セットアッパー/中継ぎエースは4登板、その他は5登板ごと）
      const pitcherRoles = teamData.pitchingRotation?.pitcherRoles || {};
      const role = pitcherRoles[player.id] || '';
      const highPressureRoles = ['closer', 'setup', 'ace_relief'];
      const threshold = highPressureRoles.includes(role) ? 4 : 5;
      if (season.games % threshold === 0) {
        adjustGrowthModifier(playerData, 0.01);
      }
    }

    // 経験値蓄積（登板1 + 投球回数。采配試合と共有）
    accruePitcherExperience(playerData, p.outs || 0);

    // QS/HQS判定（先発投手のみ）
    if (wasStarter) {
      season.gamesStarted = (season.gamesStarted || 0) + 1;
      const innings = p.outs || 0; // アウト数（18アウト = 6回）
      const earnedRuns = p.earnedRuns ?? p.runsAllowed ?? 0; // QS/HQSは自責点で判定
      // QS: 6回以上 && 自責点3以下
      if (innings >= 18 && earnedRuns <= 3) {
        season.qualityStarts = (season.qualityStarts || 0) + 1;
      }
      // HQS: 7回以上 && 自責点2以下
      if (innings >= 21 && earnedRuns <= 2) {
        season.highQualityStarts = (season.highQualityStarts || 0) + 1;
      }
    }

    // 勝敗・セーブ・ホールドは試合の最後に `recordDecisions` がまとめて記録する
  }

  // 守備成績の集計
  if (fielding) {
    const f = fielding;
    if ((f.chances || 0) > 0 || (f.errors || 0) > 0 || (f.assists || 0) > 0) {
      const season = playerData.seasonStats.batting;
      season.fieldingChances = (season.fieldingChances || 0) + (f.chances || 0);
      season.errors = (season.errors || 0) + (f.errors || 0);
      season.assists = (season.assists || 0) + (f.assists || 0); // 捕殺
    }
  }
}

// 野手が1試合（3打席以上）で溜める疲労。一人用は体力100→7・体力1→15。
// ⚠ オンラインは休養日（4ターンに1回）があるので、この式だと疲労が溜まらない（先方指摘 2026-11-15）。
//    オンラインの1日の処理だけ `withFielderGameFatigue` で式を差し替える（一人用の数字は変えない）。
// `batting` はその試合の打撃成績（`gameStats.batting`）。溜まらない出場（代打など）は 0 を返す。
// 采配した試合（`gameSetup.js`）も同じ式を使う（一人用なので差し替えは見ない）。
export const singleFielderGameFatigue = (bodyStamina, batting) =>
  batting.atBats >= 3 ? Math.round(15 - (bodyStamina / 100) * 8) : 0;
let fielderGameFatigue = singleFielderGameFatigue;
/** `run` の間だけ、野手の1試合の疲労を `gain(体力, その試合の打撃成績)` にする（終われば必ず戻す） */
export const withFielderGameFatigue = (gain, run) => {
  const previous = fielderGameFatigue;
  fielderGameFatigue = gain;
  try {
    return run();
  } finally {
    fielderGameFatigue = previous;
  }
};

// 野手の1日の回復に掛ける倍率（疲労ごと）。一人用は1のまま。
// ⚠ オンラインは「疲労が溜まるほど回復しにくい」形を `withFielderRecoveryScale` で差し替える
//   （`src/online/shared.js` の `onlineFielderRecoveryScale`）
let fielderRecoveryScale = () => 1;
/** `run` の間だけ、野手の1日の回復を `scale(疲労)` 倍にする（終われば必ず戻す） */
export const withFielderRecoveryScale = (scale, run) => {
  const previous = fielderRecoveryScale;
  fielderRecoveryScale = scale;
  try {
    return run();
  } finally {
    fielderRecoveryScale = previous;
  }
};

// 全チームの疲労を回復（日次処理）
//
// ⚠ **既定値は実ゲームと同じ 20 にすること**。以前は既定25で、実ゲームだけ
//    `dateProgression` が 20 を明示的に渡していた。ハーネスは引数なしで呼ぶので
//    **25で回っており、実ゲームより25%も回復の速いブルペンを測っていた**。
//    実測でロール別の登板数が変わる（守護神 37 → 54 / ビハインド 58 → 50）。
//    `reliefFatigue` もこの量で減るので、リリーフの起用分散に直接効く。
//
// ⚠ 野手はこの引数を使わない。体力比例の別式（下記）で回復する。
//
// スタッフの身体ケア能力で回復量にボーナス（0→×1.0、50→×1.1、100→×1.2）
export const recoverAllPitcherFatigue = (recoveryAmount = 20) => {
  Object.entries(TEAMS_DATA).forEach(([teamName, team]) => {
    if (!team || !team.players) return;

    // スタッフの身体ケアボーナス
    const staffBonus = team.corporateData?.staff ? getTeamStaffBonus(team.corporateData.staff) : null;
    const bodyCare = staffBonus ? (staffBonus.bodyCare || 0) : 0;
    const bodyCareMult = 1.0 + (bodyCare / 100) * 0.2;

    // 選手個人の疲労回復（回復能力が高いほど多く回復）
    // 出場した選手はその日は回復しない（代打・代走・守備固め・ワンポイントも含む）。
    // 試合処理で _playedToday が立つ → ここで消費してスキップする。
    team.players.forEach(player => {
      if (player._playedToday) {
        delete player._playedToday;
        return;
      }
      if (player.fatigue && player.fatigue > 0) {
        const recoveryAbility = player.physical?.recovery || 50;
        let actualRecovery;
        if (player.position === 'pitcher') {
          // 投手: ベース回復 recoveryAmount（既定20）×(0.7〜1.3)（ローテ維持のため従来式）
          const recoveryMult = 0.7 + (recoveryAbility / 100) * 0.6;
          actualRecovery = Math.round(recoveryAmount * recoveryMult * bodyCareMult);
        } else {
          // 野手: 1日回復 = 体力 ×(0.25 + 回復力/100×0.60)（回復0→25%,50→55%,100→85%）
          const body = player.physical?.bodyStamina ?? 50;
          const pct = 0.25 + (recoveryAbility / 100) * 0.60;
          actualRecovery = Math.round(body * pct * bodyCareMult * fielderRecoveryScale(player.fatigue));
        }
        player.fatigue = Math.max(0, player.fatigue - actualRecovery);
      }
    });

    // リリーフ投手の疲労回復
    if (team.pitchingRotation && team.pitchingRotation.reliefFatigue) {
      Object.keys(team.pitchingRotation.reliefFatigue).forEach(id => {
        team.pitchingRotation.reliefFatigue[id] = Math.max(0,
          team.pitchingRotation.reliefFatigue[id] - recoveryAmount
        );
      });
    }
  });
};

// 試合シミュレーション用のチーム複製。試合中に一切参照しない重い履歴/通算系
// フィールドを除外して複製することで、1試合あたりのディープコピーを約2倍高速化する。
// 成績は最後に TEAMS_DATA（原本）へ書き戻すため、コピーに履歴がなくても問題ない。
const SIM_CLONE_OMIT = new Set([
  'growthHistory', 'statsHistory', 'careerHistory', 'careerStats', 'previousSeasonStats',
]);
const cloneTeamForSim = (team) =>
  JSON.parse(JSON.stringify(team, (k, v) => (SIM_CLONE_OMIT.has(k) ? undefined : v)));

// スタメン設定を適用（なければAI生成）
// AI監督は毎試合新しくスタメンを決める
const applyLineupSettings = (teamData, teamName) => {
  const settings = teamData.lineupSettings;
  const isUserTeam = settings?.battingOrder?.length > 0;

  if (!isUserTeam) {
    // AI監督が毎試合スタメンを決定
    // currentStarterIndex は selectStarterFromRotation が進める責務を持つため、
    // generateAILineup が進めた分を復元して二重進行を防ぐ
    const rot = TEAMS_DATA[teamName]?.pitchingRotation;
    const savedIdx = rot?.currentStarterIndex;
    generateAILineup(teamData, teamName);
    if (rot && savedIdx !== undefined) rot.currentStarterIndex = savedIdx;
    return;
  }

  // まず全員の打順を0にリセット（DH の印も外す。`generateAILineup` の説明を参照）
  teamData.players.forEach(p => { p.battingOrder = 0; delete p._isDH; });

  // lineupSettingsから打順と守備位置を適用（DHは打順のみ、ポジション変更しない）
  applyBattingOrderEntries(teamData.players, settings.battingOrder);
};

const simulateGame = (homeTeamName, awayTeamName, isCupGame = false, observer = null) => {

  // TEAMS_DATAからチームデータを取得
  if (!TEAMS_DATA || !TEAMS_DATA[homeTeamName] || !TEAMS_DATA[awayTeamName]) {
    // ⚠ どちらが欠けているか出さないと追えない（0-0引分で静かに返してしまうため）
    const missing = [!TEAMS_DATA?.[homeTeamName] && homeTeamName, !TEAMS_DATA?.[awayTeamName] && awayTeamName]
      .filter(Boolean).join(' / ');
    console.error(`チームデータが見つかりません: ${missing}（${awayTeamName} @ ${homeTeamName}）`);
    return { homeScore: 0, awayScore: 0, result: '引分 0-0', winner: null };
  }

  const homeTeamData = cloneTeamForSim(TEAMS_DATA[homeTeamName]);
  const awayTeamData = cloneTeamForSim(TEAMS_DATA[awayTeamName]);
  // 登録が捕手の選手。⚠ 打順を当てる・代打・守備固めで position を書き換えるので、その前に控える
  //    （`restoreRealCatcher`。捕手に出した代打がそのままマスクをかぶっていた）
  const registeredCatchers = new Set(
    [...homeTeamData.players, ...awayTeamData.players].filter(p => p.position === 'catcher').map(p => p.id),
  );

  applyLineupSettings(homeTeamData, homeTeamName);
  applyLineupSettings(awayTeamData, awayTeamName);
  // 先発で捕手に就いた選手（人やCPUが打順で決めた形。登録が捕手でなくても試合中に替えない）
  const startingCatchers = new Set(
    [...homeTeamData.players, ...awayTeamData.players]
      .filter(p => p.position === 'catcher' && p.battingOrder > 0 && !p._isDH).map(p => p.id),
  );

  const useDH = LEAGUE_SETTINGS.useDH;
  const pitcherBattingOrder = useDH ? 0 : 9;

  // 投手ローテーションから先発投手を選択（`autoSim/pregame.js`）
  const homeStarter = selectStarterFromRotation(homeTeamData, homeTeamName, { isCupGame, useDH });
  const awayStarter = selectStarterFromRotation(awayTeamData, awayTeamName, { isCupGame, useDH });

  // 試合状態の初期化（`autoSim/pregame.js`）
  const gameState = createAutoGameState(homeTeamData, awayTeamData, homeStarter, awayStarter);
  observer?.start?.({ homeTeam: gameState.homeTeam, awayTeam: gameState.awayTeam });
  const observeDecisions = () => observeDecisionLog(gameState.decisionLog, {
    score: gameState.score, pitcherIds: gameState.currentPitcherId,
  });

  // 現在の打者を取得
  const getCurrentBatter = (team) => {
    return team.players.find(p => p.battingOrder === team.currentBatterOrder) || team.players[0];
  };

  // 現在の投手を取得
  const getCurrentPitcher = (team) => {
    // currentPitcherIdで追跡（DH制で複数pitcherがbattingOrder=0を持つ問題を回避）
    const teamKey = team === gameState.homeTeam ? 'home' : 'away';
    const currentId = gameState.currentPitcherId?.[teamKey];
    if (currentId) {
      const tracked = team.players.find(p => p.id === currentId);
      if (tracked) return tracked;
    }
    // フォールバック: position + battingOrder
    const pitcher = team.players.find(p => p.position === 'pitcher' && (p.battingOrder === pitcherBattingOrder || p.battingOrder === 9));
    if (pitcher) return pitcher;

    const reliever = team.players.find(p => isPitcherPlayer(p) && p.pitching && p.isActive !== false);
    if (reliever) return reliever;

    return team.players.find(p => p.pitching?.stamina >= 100);
  };

  // 現在の捕手を取得
  const getCurrentCatcher = (team) => {
    // ⚠ 出場中の捕手を先に探す（代打・守備固めで退いた捕手も position='catcher' のまま残る）
    return team.players.find(p => p.position === 'catcher' && p.battingOrder > 0 && !p._isDH)
      || team.players.find(p => p.position === 'catcher') || team.players[0];
  };

  // 守備データを構築（中身は pitchEngine.js の fieldDefenseOf。采配の試合と共用）
  const buildDefense = (team) => fieldDefenseOf(team, getCurrentPitcher(team));

  // 守備機会（刺殺・補殺）を1つ記録する。守備位置が取れないものは無視する
  const addFieldingChance = (team, position) => {
    if (!position || !team) return;
    // 投手は打順で探さない（DH制では打順が無い）。いまマウンドにいる投手に付ける
    const f = position === 'pitcher'
      ? getCurrentPitcher(team)
      : team.players.find(p => p.position === position && p.battingOrder >= 1 && !p._isDH);
    if (f?.gameStats?.fielding) f.gameStats.fielding.chances++;
  };

  // 走者の生還・失点と自責点・押し出し・バント安打の進塁（`autoSim/runScoring.js`）
  const { chargedPitcherOf, creditRuns, scoreRun, forceAdvanceOnWalk, advanceOnBuntHit } = createRunScoring(gameState);

  // CPU の采配（代打・守備固め・継投）。中身は cpuTactics.js（采配の試合と共用の正本）
  const { considerPinchHitter, considerMidInningPitcherChange, recoverStarterDamage, afterHalfInning } =
    createCpuTactics({ gameState, homeTeamName, awayTeamName, useDH, registeredCatchers, startingCatchers, getCurrentPitcher });

  // 打席シミュレーション（`autoSim/atBat.js`。盗塁は `steal.js`、バントは `bunt.js`、安打の進塁は `runnerAdvance.js`）
  const simulateAtBat = createAtBat({
    gameState, observer, homeStarter, awayStarter,
    getCurrentBatter, getCurrentPitcher, getCurrentCatcher, buildDefense, addFieldingChance,
    considerPinchHitter, considerMidInningPitcherChange, observeDecisions,
    scoreRun, chargedPitcherOf, creditRuns, forceAdvanceOnWalk, advanceOnBuntHit,
  });

  // イニングシミュレーション
  const simulateInning = () => {
    gameState.outs = 0;
    gameState.bases = [false, false, false];
    // 自責点判定はイニング単位でリセットする。
    // 塁が空になるこのタイミングで、失策出塁フラグも全選手からクリアしておく
    // （次のイニング以降に持ち越さないため）。
    gameState.inningErrorOuts = 0;
    gameState.homeTeam.players.forEach(p => { if (p._reachedOnError) delete p._reachedOnError; delete p._chargedToId; });
    gameState.awayTeam.players.forEach(p => { if (p._reachedOnError) delete p._reachedOnError; delete p._chargedToId; });

    const inningLabel = `${gameState.inning}回${gameState.isTopInning ? '表' : '裏'}`;
    const offenseTeam = gameState.isTopInning ? gameState.awayTeam.name : gameState.homeTeam.name;
    // 回ごとの得点（紙面の「逆転」「先制」に使う）。⚠ 乱数は引かない（記録するだけ）
    const offenseKey = gameState.isTopInning ? 'away' : 'home';
    const runsBeforeInning = gameState.score[offenseKey];

    // イニング開始時の失点を記録（イニング失点計算用）
    // 守備チーム = 攻撃チームの反対
    const defenseKey = gameState.isTopInning ? 'home' : 'away';
    const defenseTeamForInning = gameState.isTopInning ? gameState.homeTeam : gameState.awayTeam;
    const defPitcher = getCurrentPitcher(defenseTeamForInning);
    if (defPitcher) {
      const defPitcherData = defenseTeamForInning.players.find(p => p.id === defPitcher.id);
      gameState.inningStartRuns[defenseKey] = defPitcherData?.gameStats?.pitching?.runsAllowed || 0;
    }

    let atBats = 0;
    while (gameState.outs < 3 && atBats < 50) {  // 無限ループ防止（打席数制限）
      simulateAtBat();
      atBats++;
      observeDecisions();   // リードが入れ替わったら、その時の両チームの投手を責任投手として記録
      // サヨナラ: 9回以降の裏にホームが勝ち越した時点で試合終了。
      // ⚠ 以前は3アウトまで攻撃が続き、余分な得点が打者・投手の成績と勝敗に混ざっていた
      if (!gameState.isTopInning && gameState.inning >= 9
          && gameState.score.home > gameState.score.away) {
        gameState.walkOff = true;
        break;
      }
    }

    if (atBats >= 50) {
      console.error(`${inningLabel}: 異常な打席数（${atBats}打席）。強制終了します。`);
      // ゲーム状態を正常化: アウトを3にしてベースをクリア
      gameState.outs = 3;
      gameState.bases = [false, false, false];
    }

    gameState.lineScore[offenseKey].push(gameState.score[offenseKey] - runsBeforeInning);
    // イニング終了処理
    if (gameState.isTopInning) {
      gameState.isTopInning = false;
    } else {
      gameState.isTopInning = true;
      gameState.inning++;
    }

    recoverStarterDamage();

    // ⚠ **試合が終わった半イニングの後は、継投も守備固めもしない**。以前はここが
    //    試合終了後にも走り、投げない投手に登板記録と救援疲労（+50）が付き、
    //    守備固めで入った控えは「出場した」扱いで翌日の回復を失っていた。
    //    判定は下の試合ループと同じ `isGameOver`（サヨナラもここで終わりになる）。
    if (isGameOver()) return;

    // 投手スタミナ回復 & AI監督機能（役割ベースの投手交代・登板制限）
    [gameState.homeTeam, gameState.awayTeam].forEach(team => afterHalfInning(team));
  };

  // 半イニングを終えた時点で試合が終わったか（`isTopInning` は反転済み）。
  // 半イニングの後の継投・守備固め（`simulateInning`）と下の試合ループが共用する。
  // サヨナラ（`walkOff`）は「9回以降の裏を終えて差がある」に含まれる
  const isGameOver = () => {
    const endedTop = !gameState.isTopInning;  // いま終わったのが表か
    const inn = endedTop ? gameState.inning : gameState.inning - 1;
    if (inn < 9) return false;
    const { home, away } = gameState.score;
    return endedTop ? home > away : (home !== away || inn >= MAX_INNINGS);
  };

  // 試合実行
  // ⚠ 終了判定は**半イニングごと**に行うこと。以前は
  //    `inning <= 9 || (inning > 9 && 同点)` だったので、延長の表に勝ち越した瞬間に
  //    （裏を打たせずに）試合が終わっていた（延長で決着した試合の約6%＝全試合の約6%）。
  //    9回以降: 表の終了時にホームがリード → 裏は不要 / 裏の終了時に差がある → 決着。
  //    延長は規定の上限まで（既定12回。その回の裏を終えて同点なら引き分け）
  // ⚠ 勝ち抜きの大会（`isCupGame`）は規定の上限を使わず、従来どおり12回まで。
  //    規定はリーグ戦のためのもので、上限を9回にすると、裏で回っている
  //    大会の試合まで引き分けが増え、勝者が強さのくじ（`simulateQuickMatch`）で決まっていた
  const MAX_INNINGS = isCupGame ? 12 : normalizeMaxExtraInnings(LEAGUE_SETTINGS.maxExtraInnings);
  for (;;) {
    simulateInning();                         // 終わると isTopInning が反転済み
    if (isGameOver()) break;
  }

  // 試合結果
  const homeScore = gameState.score.home;
  const awayScore = gameState.score.away;
  let result;
  let winner;

  if (homeScore > awayScore) {
    result = `${homeTeamName} ${homeScore}-${awayScore}`;
    winner = homeTeamName;
  } else if (awayScore > homeScore) {
    result = `${awayTeamName} ${awayScore}-${homeScore}`;
    winner = awayTeamName;
  } else {
    result = `引分 ${homeScore}-${awayScore}`;
    winner = null;
  }

  // 試合終了後、選手のシーズン成績と通算成績を更新
  const updatePlayerSeasonStats = (team) => {
    // 先発投手のIDを特定（pitcherAppearancesはリリーフ投手のみ記録されるため、
    // リリーフリストに含まれない＆投球イニングがある投手＝先発投手）
    const teamKey = team === gameState.homeTeam ? 'home' : 'away';
    const reliefIds = new Set(gameState.pitcherAppearances[teamKey].map(a => a.id));

    team.players.forEach(player => {
      if (!player.gameStats) return;

      // TEAMS_DATAの該当選手を取得（参照を更新）
      const teamData = TEAMS_DATA[team.name];
      if (!teamData) return;

      const playerData = teamData.players.find(p => p.id === player.id);
      if (!playerData) return;

      // 中身は writeBackGameStats（采配の試合と共用）
      writeBackGameStats(playerData, teamData, player, {
        batting: player.gameStats.batting || {},
        pitching: player.gameStats.pitching || {},
        fielding: player.gameStats.fielding || null,
        // 先発かどうかはリリーフリストに含まれないかで判定（投球回数ではなく登板種別）
        wasStarter: !reliefIds.has(player.id),
      });
    });
  };

  // ホームチームとアウェイチームの成績を更新
  updatePlayerSeasonStats(gameState.homeTeam);
  updatePlayerSeasonStats(gameState.awayTeam);

  // 勝利・敗戦・セーブ・ホールド（リードの移り変わりから。pitcherDecisions.js）
  const decisions = decisionsFromResult({
    homeScore, awayScore, homeTeam: gameState.homeTeam, awayTeam: gameState.awayTeam,
    decisionLog: gameState.decisionLog,
  });
  if (winner) {
    recordDecisions(decisions, {
      winTeam: winner, loseTeam: winner === homeTeamName ? awayTeamName : homeTeamName,
    }, TEAMS_DATA);
  }

  return {
    homeScore,
    awayScore,
    result,
    winner,
    homeTeam: gameState.homeTeam,
    awayTeam: gameState.awayTeam,
    pitcherChanges: gameState.pitcherChanges,
    decisionLog: gameState.decisionLog,
    decisions,
    lineScore: gameState.lineScore,
    walkOff: !!gameState.walkOff,
    pitcherAppearances: gameState.pitcherAppearances
  };
};

export const autoSimulateGame = (homeTeamName, awayTeamName, isCupGame = false, seed = null, observer = null) =>
  seed === null ? simulateGame(homeTeamName, awayTeamName, isCupGame, observer)
    : withSeededRandom(seed, () => ({ ...simulateGame(homeTeamName, awayTeamName, isCupGame, observer), rngSeed: seed }));

