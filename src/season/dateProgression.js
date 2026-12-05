// ============================================================
// 日付進行機能 - dateProgression.js
// 日付を進めてフェーズを遷移
// ============================================================

import { advanceDate, getCurrentPhase, SEASON_PHASES, updateStandings, generatePlayoffSchedule, updatePlayoffProgress, compareStandings } from './seasonManager.js';
import { recoverAllPitcherFatigue } from '../game/autoSimulation.js';
import { updateAllPlayersCondition } from '../game/condition.js';
import { getModeCapabilities } from '../game/modeCapabilities.js';

/**
 * 日付を進行（1日/1週間/1ヶ月）
 * @param {Object} seasonData - シーズンデータ
 * @param {number} days - 進める日数（7: 1週間、30: 1ヶ月目安）
 * @returns {Object} 更新されたシーズンデータ
 */
export const progressDate = (seasonData, days = 1) => {
  const newDate = advanceDate(seasonData.currentDate, days);
  const phaseOpts = seasonData.settings?.universityMode ? { universityMode: true } : undefined;
  const newPhase = getCurrentPhase(newDate.month, newDate.day, phaseOpts, newDate.year);

  // 投手の疲労を回復（1日あたり20）+ コンディション更新
  for (let i = 0; i < days; i++) {
    recoverAllPitcherFatigue(20);
    updateAllPlayersCondition();
  }

  return {
    ...seasonData,
    currentDate: newDate,
    phase: newPhase
  };
};

// ⚠ **`progressToNextGame`（次の試合日まで一気に進める）はここから除去した**。
//    `currentDate` を次の試合日に差し替えるだけだったので、間の日の試合・背景の大会・
//    イベント判定に加えて、`progressDate` の日数ループ
//    （`recoverAllPitcherFatigue` と `updateAllPlayersCondition`）まで抜けていた。
//    イベントは日付の完全一致でしか発火しないので、飛ばした日の分は戻ってこない。
//    「次の試合まで」は日程画面の `useAutoAdvance`（`src/components/dateProgress/autoAdvance.js`）で**1日進行を繰り返す**形に作り直した。
//    呼び出し元（`handleProgressToNextGame` → `ScheduleScreen` の未使用プロップ）も
//    まとめて除去済み。復活させないこと。
// ⚠ **`progressToNextPhase`（次のフェーズの開始日まで一気に進める）も同じ理由で除去した**
//    （2026-11-10 総合監査）。日付を次のフェーズの初日に差し替えるだけで、呼び出し元の
//    `handleProgressToNextPhase` が残り試合をまとめて消化していた。どちらも、どこからも
//    開けない日程表（`ScheduleScreen`）からしか呼ばれておらず、画面ごと除いた。

/**
 * 試合結果を記録
 * @param {Object} seasonData - シーズンデータ
 * @param {Object} gameResult - 試合結果
 *   - date: 日付
 *   - home: ホームチーム名
 *   - away: アウェイチーム名
 *   - homeScore: ホーム得点
 *   - awayScore: アウェイ得点
 * @returns {Object} 更新されたシーズンデータ
 */
export const recordGameResult = (seasonData, gameResult) => {
  // 大学モード春秋制: 秋季初試合（9月以降）を記録する前に春季順位をスナップショット
  let baseData = seasonData;
  if (
    seasonData.settings?.universityMode &&
    !seasonData.springStandings &&
    (gameResult.date?.month || 0) >= 9
  ) {
    baseData = {
      ...seasonData,
      springStandings: seasonData.standings.map(s => ({ ...s })),
      standings: seasonData.standings.map(s => ({
        team: s.team, wins: 0, losses: 0, draws: 0, winRate: 0, gamesPlayed: 0,
      })),
    };
  }

  // スケジュールの該当試合を更新
  const updatedSchedule = baseData.schedule.map(game => {
    if (
      game.date.year === gameResult.date.year &&
      game.date.month === gameResult.date.month &&
      game.date.day === gameResult.date.day &&
      game.home === gameResult.home &&
      game.away === gameResult.away
    ) {
      return {
        ...game,
        ...(gameResult.rngSeed == null ? {} : { rngSeed: gameResult.rngSeed }),
        result: {
          homeScore: gameResult.homeScore,
          awayScore: gameResult.awayScore,
          ...(gameResult.rngSeed == null ? {} : { rngSeed: gameResult.rngSeed })
        }
      };
    }
    return game;
  });

  // 順位表を更新
  const updatedStandings = gameResult.phase === SEASON_PHASES.PLAYOFFS
    || baseData.schedule.some(game => game.phase === SEASON_PHASES.PLAYOFFS
      && game.home === gameResult.home && game.away === gameResult.away
      && game.date.year === gameResult.date.year && game.date.month === gameResult.date.month
      && game.date.day === gameResult.date.day)
    ? baseData.standings : updateStandings(baseData.standings, gameResult);

  // 試合結果リストに追加
  const updatedResults = [...baseData.results, gameResult];

  return {
    ...baseData,
    schedule: updatedSchedule,
    standings: updatedStandings,
    results: updatedResults
  };
};

/**
 * フェーズ遷移時の自動処理
 * @param {Object} seasonData - シーズンデータ
 * @param {string} newPhase - 新しいフェーズ
 * @returns {Object} 更新されたシーズンデータ
 */
export const handlePhaseTransition = (seasonData, newPhase) => {
  let updatedSeasonData = { ...seasonData, phase: newPhase };

  switch (newPhase) {
    case SEASON_PHASES.PLAYOFFS: {
      // 社会人モードは都市対抗・日本選手権がプレーオフ代替→リーグ戦プレーオフはスキップ
      if (!getModeCapabilities(seasonData.settings).leaguePlayoffs) break;
      // プレーオフ開始時：上位チームを取得してプレーオフスケジュールを生成
      let topTeams;
      const playoffFormat = seasonData.settings.playoffFormat;
      const leagueFormat = seasonData.settings.leagueFormat || 'single';
      const teamsNeeded = playoffFormat === 'tournament' ? 4 : 2;

      if (leagueFormat === 'two') {
        // 2リーグ制: リーグ別に上位チームを取得
        const allTeamNames = seasonData.settings.teamNames || Object.keys(seasonData.standings.reduce((acc, s) => { acc[s.team] = true; return acc; }, {}));
        const halfTeams = Math.floor(allTeamNames.length / 2);
        const league1Teams = allTeamNames.slice(0, halfTeams);
        const league2Teams = allTeamNames.slice(halfTeams);

        const sorted = [...seasonData.standings].sort(compareStandings);
        const l1Sorted = sorted.filter(s => league1Teams.includes(s.team));
        const l2Sorted = sorted.filter(s => league2Teams.includes(s.team));

        if (teamsNeeded === 4) {
          // トーナメント: 各リーグ1位2位（L1-1位 vs L2-2位、L2-1位 vs L1-2位）
          topTeams = [l1Sorted[0]?.team, l2Sorted[0]?.team, l1Sorted[1]?.team, l2Sorted[1]?.team].filter(Boolean);
        } else {
          // 3回戦/5回戦: 両リーグ1位同士
          topTeams = [l1Sorted[0]?.team, l2Sorted[0]?.team].filter(Boolean);
        }
      } else {
        // 1リーグ制: 年間順位から上位チームを取得
        // `playoffTeamNames` は対人版（2部制）だけが渡す。1部の球団に絞らないと
        // 2部の首位がプレーオフに出て優勝してしまう。一人用は渡さないので従来どおり
        const eligible = seasonData.settings.playoffTeamNames;
        topTeams = [...seasonData.standings]
          .filter(t => !Array.isArray(eligible) || eligible.includes(t.team))
          .sort(compareStandings)
          .slice(0, teamsNeeded)
          .map(t => t.team);
      }

      if (topTeams.length < teamsNeeded) break;
      const playoffSchedule = generatePlayoffSchedule(
        topTeams,
        playoffFormat,
        seasonData.currentDate.year
      );

      // 既存スケジュールのプレーオフ部分を置き換え
      updatedSeasonData.schedule = [
        ...seasonData.schedule.filter(g => g.phase !== SEASON_PHASES.PLAYOFFS),
        ...playoffSchedule
      ];
      break;
    }

    case SEASON_PHASES.DRAFT:
      // ドラフト開始時：新人選手リストを生成（将来実装）
      break;

    case SEASON_PHASES.CONTRACT:
      // 契約更改：画面遷移はApp.jsx側で処理
      break;

    case SEASON_PHASES.OFF_SEASON:
      // オフシーズン開始時：シーズン統計を保存
      break;

    default:
      break;
  }

  return updatedSeasonData;
};


export { updatePlayoffProgress };

// ES module exports
