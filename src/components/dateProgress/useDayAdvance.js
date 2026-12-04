// 日を進める処理（1日進行・その日の試合と背景の大会の消化・試合前の選択・大会の試合の開始・
// 采配した試合の後の再開）。DateProgressScreen.jsx から切り出したフック。
// ⚠ 日をまとめて進める導線（次の試合まで・開発用の早送り）は、ここの `handleProgressDate(1)` を繰り返す。
//    止まる条件は `handleProgressDate` の戻り値が唯一の正本（CLAUDE.md の不変条件）。
import { useRef, useEffect } from 'react';
import { simulateScheduledGamesOnDate } from '../../game/daySimulation.js';
import { advanceBackgroundTournaments } from '../../game/backgroundProgression.js';
import { TEAMS_DATA, LEAGUE_SETTINGS } from '../../teams-data.js';
import { SEASON_PHASES } from '../../season/seasonManager.js';
import { getScheduleByDate } from '../../season/scheduleGenerator.js';
import { progressDate } from '../../season/dateProgression.js';
import { ensureCompleteLineup } from '../../game/lineup.js';
import { simulateQualifierOnDate, simulateMainTournamentOnDate, getUserMatchOnDate, getUserNihonSenshukenMatchOnDate, simulateNihonSenshukenOnDate, simulateRegionalTournamentOnDate, getUserRegionalTournamentMatchOnDate } from '../../corporate/toshitaikou.js';
import { simulateParallelWorldDate } from '../../corporate/parallelWorldManager.js';
import { WORLD_DATA } from '../../corporate/worldData.js';
import { updateAllTeamReputations, resetIndependentLeagueSchedules } from '../../corporate/corporateInit.js';
import { checkScoutMissionCompletion, processAutoInvestigation, advanceFavoriteBonus } from '../../corporate/scoutingSystem.js';
import { processUniversityScoutDay } from '../../university/universityScout.js';
import { getUserUniversityTournamentMatchOnDate } from '../../university/universityTournament.js';
import { PHASE_EVENT_INFO, checkAndTriggerEvents } from './dayEvents.js';

// 毎回の描画で呼ぶ（返す関数はその描画の seasonData・state を読む。以前の画面の中の関数と同じ）
export function useDayAdvance({
  seasonData, setSeasonData, onForceEvent, onSetupManagedGame,
  userTeamName, isUniversity, currentPhase, selectedMonth, setSelectedMonth,
  isSimulating, setIsSimulating, setShowGameChoiceModal, setShowTournamentMatchModal,
  setPendingPhaseEvent, setKoshienNotice, setIsGeneratingTournament, setSelectedRegionTab,
  setScoutReportNotifications, setSkipNoticeGameId,
}) {
  const eventCtx = {
    seasonData, setSeasonData, userTeamName, isUniversity, onForceEvent,
    setKoshienNotice, setIsGeneratingTournament, setSelectedRegionTab, setPendingPhaseEvent,
  };

  const autoFillLineup = () => {
    return ensureCompleteLineup(TEAMS_DATA[userTeamName], LEAGUE_SETTINGS.useDH);
  };

  // 戻り値は「日付を進めたか」。false は**何かが引き止めた**（モーダルを出した・
  // スタメンが作れなかった）という意味で、「次の試合まで」の連続進行がここで止まる。
  // ⚠ 止まる条件をループ側に書き写さないこと。条件はこの関数が唯一の正本で、
  //    写しを置くと片方だけ増えて取りこぼす（大会が6種類あるので特に危ない）。
  const handleProgressDate = (days) => {
    if (isSimulating) return false;
    // 未処理のフェーズ移行イベントがあれば、日付を進めずにダイアログを出し直す
    if (seasonData.pendingPhaseEvent) {
      const t = seasonData.pendingPhaseEvent;
      const info = PHASE_EVENT_INFO[t];
      setPendingPhaseEvent({ eventType: t, label: info?.label || t, desc: info?.desc || '', data: seasonData });
      return false;
    }
    if ((currentPhase === SEASON_PHASES.REGULAR_SEASON || currentPhase === SEASON_PHASES.PLAYOFFS) && !autoFillLineup()) {
      alert('スタメンを自動補完できませんでした。編成で打順を設定してください。');
      return false;
    }

    // 都市対抗トーナメントのユーザー試合チェック
    if (seasonData.toshitaikou?.generated) {
      const tournamentMatch = getUserMatchOnDate(seasonData.toshitaikou, seasonData.currentDate, userTeamName);
      if (tournamentMatch) {
        setShowTournamentMatchModal(tournamentMatch);
        return false;
      }
    }

    // 地域トーナメントのユーザー試合チェック
    if (seasonData.regionalTournament?.generated && seasonData.regionalTournament.phase !== 'done') {
      const rtMatch = getUserRegionalTournamentMatchOnDate(seasonData.regionalTournament, seasonData.currentDate, userTeamName);
      if (rtMatch) {
        setShowTournamentMatchModal(rtMatch);
        return false;
      }
    }

    // 日本選手権のユーザー試合チェック
    if (seasonData.nihonSenshuken?.generated && seasonData.nihonSenshuken.phase !== 'done') {
      const nsMatch = getUserNihonSenshukenMatchOnDate(seasonData.nihonSenshuken, seasonData.currentDate, userTeamName);
      if (nsMatch) {
        setShowTournamentMatchModal(nsMatch);
        return false;
      }
    }

    // クラブ選手権のユーザー試合チェック
    if (seasonData.clubSenshuken?.generated && seasonData.clubSenshuken.phase !== 'done') {
      const csMatch = getUserNihonSenshukenMatchOnDate(seasonData.clubSenshuken, seasonData.currentDate, userTeamName);
      if (csMatch) {
        const clubMatch = { ...csMatch, bracketType: csMatch.bracketType?.replace('nihon_senshuken', 'club_senshuken') || 'club_senshuken', type: csMatch.type?.replace('nihon_senshuken', 'club_senshuken') || 'club_senshuken' };
        setShowTournamentMatchModal(clubMatch);
        return false;
      }
    }

    // 大学トーナメントのユーザー試合チェック
    if (seasonData.universityChampionship?.generated && seasonData.universityChampionship.phase !== 'done') {
      const ucMatch = getUserUniversityTournamentMatchOnDate(seasonData.universityChampionship, seasonData.currentDate, userTeamName);
      if (ucMatch) {
        setShowTournamentMatchModal({ ...ucMatch, type: 'university_championship' });
        return false;
      }
    }
    if (seasonData.meijiJingu?.generated && seasonData.meijiJingu.phase !== 'done') {
      const mjMatch = getUserUniversityTournamentMatchOnDate(seasonData.meijiJingu, seasonData.currentDate, userTeamName);
      if (mjMatch) {
        setShowTournamentMatchModal({ ...mjMatch, type: 'meiji_jingu' });
        return false;
      }
    }

    // ユーザーチームの試合があるかチェック
    const todayGames = getScheduleByDate(seasonData.schedule, seasonData.currentDate);
    const userGame = todayGames.find(g => !g.result && (g.home === userTeamName || g.away === userTeamName));

    if (userGame && onSetupManagedGame && (currentPhase === SEASON_PHASES.REGULAR_SEASON || currentPhase === SEASON_PHASES.PLAYOFFS)) {
      setShowGameChoiceModal(true);
      return false;
    }

    // 試合がない日 or ユーザー試合がない → 通常進行
    executeSkipDay(days);
    return true;
  };

  const executeSkipDay = (days) => {
    setIsSimulating(true);
    const { data: afterSimData } = simulateScheduledGamesOnDate(seasonData);
    let newSeasonData = progressDate(afterSimData, days);
    if (newSeasonData._resumeDayAfterManagedGame) newSeasonData = { ...newSeasonData, _resumeDayAfterManagedGame: false };

    // 平行世界の試合をシミュレーション
    if (WORLD_DATA.initialized) {
      simulateParallelWorldDate(seasonData.currentDate);
    }

    // 都市対抗トーナメントを日付ベースで進行
    if (newSeasonData.toshitaikou?.generated) {
      const td = JSON.parse(JSON.stringify(newSeasonData.toshitaikou));
      const dateObj = seasonData.currentDate;

      // 予選を日付ベースで進行
      if (!td.qualifiersDone && td.qualifiers) {
        for (const regionId of Object.keys(td.qualifiers)) {
          simulateQualifierOnDate(td.qualifiers[regionId], dateObj, userTeamName);
        }
        const allDone = Object.values(td.qualifiers).every(q => q.phase === 'done');
        td.qualifiersDone = allDone;
        td.userQualifierDone = !td.userRegionId || td.qualifiers[td.userRegionId]?.phase === 'done';
      }

      // 本戦を日付ベースで進行
      if (td.mainTournament && td.mainTournament.phase !== 'done') {
        simulateMainTournamentOnDate(td.mainTournament, dateObj, userTeamName);
        if (td.mainTournament.phase === 'done') {
          td.champion = td.mainTournament.champion;
          td.runnerUp = td.mainTournament.runnerUp;
          td.mainDone = true;
        }
      }

      newSeasonData = { ...newSeasonData, toshitaikou: td };
    }

    // 地域トーナメントの試合を消化
    if (newSeasonData.regionalTournament?.generated && newSeasonData.regionalTournament.phase !== 'done') {
      const rt = JSON.parse(JSON.stringify(newSeasonData.regionalTournament));
      simulateRegionalTournamentOnDate(rt, seasonData.currentDate, userTeamName);
      newSeasonData = { ...newSeasonData, regionalTournament: rt };
    }

    // 日本選手権の試合を消化
    if (newSeasonData.nihonSenshuken?.generated && newSeasonData.nihonSenshuken.phase !== 'done') {
      const ns = JSON.parse(JSON.stringify(newSeasonData.nihonSenshuken));
      simulateNihonSenshukenOnDate(ns, seasonData.currentDate, userTeamName);
      newSeasonData = { ...newSeasonData, nihonSenshuken: ns };
    }

    // クラブ選手権の試合を消化
    if (newSeasonData.clubSenshuken?.generated && newSeasonData.clubSenshuken.phase !== 'done') {
      const cs = JSON.parse(JSON.stringify(newSeasonData.clubSenshuken));
      simulateNihonSenshukenOnDate(cs, seasonData.currentDate, userTeamName);
      newSeasonData = { ...newSeasonData, clubSenshuken: cs };
    }

    if (!seasonData.settings?.corporateMode) advanceBackgroundTournaments(seasonData.currentDate);

    // 大学モード: スカウト調査＋注目ボーナスの日次処理
    if (isUniversity && WORLD_DATA._universityScout?.candidates) {
      const uniRank = TEAMS_DATA[userTeamName]?.universityData?.rank || 'C';
      const uniRep = TEAMS_DATA[userTeamName]?.universityData?.reputation ?? 30;
      processUniversityScoutDay(WORLD_DATA._universityScout.candidates, newSeasonData.currentDate, uniRank, uniRep);
    }

    // スカウト派遣の完了チェック + 自動調査 + お気に入りボーナス
    if (seasonData.settings?.corporateMode) {
      const userTeam = TEAMS_DATA[userTeamName];
      if (userTeam?.corporateData?.scoutMissions) {
        const completedMissions = checkScoutMissionCompletion(userTeam, newSeasonData.currentDate, newSeasonData.year || 1);
        if (completedMissions.length > 0) {
          setScoutReportNotifications(prev => [...prev, ...completedMissions]);
        }
        processAutoInvestigation(userTeam, newSeasonData.currentDate);
      }
      advanceFavoriteBonus(userTeam, newSeasonData.currentDate);
    }

    // 2ヶ月ごとの注目度更新（6月/8月/10月に月をまたいだ時）
    const oldMonth = seasonData.currentDate?.month;
    const newMonth = newSeasonData.currentDate?.month;
    if (oldMonth !== newMonth && [6, 8, 10].includes(newMonth)) {
      updateAllTeamReputations(newSeasonData);
    }

    if (newSeasonData.currentDate.month !== selectedMonth) setSelectedMonth(newSeasonData.currentDate.month);
    const finalData = checkAndTriggerEvents(eventCtx, seasonData, newSeasonData);
    if (finalData !== null) setSeasonData(finalData);
    setIsSimulating(false);
  };

  // 采配した試合の後は、その日の残り（他の試合・背景の大会・日次処理・イベント判定）を
  // 通常の日送りと同じ経路で済ませてから翌日へ進む（`gameSetup` が印を付けて戻ってくる）
  //
  // ⚠ **印（フラグ）だけでは二重実行を止められない**。印を落とすのは `executeSkipDay` の中の
  //    `setSeasonData` 経由なので、同じコミットで2回走ると**どちらも印が立ったまま**通る。
  //    `isSimulating` も `setState` なので同じ理由で間に合わない（旧実装はこれだけだった）。
  //    `executeSkipDay` は先頭で `simulateScheduledGamesOnDate` を呼ぶので、2回通ると
  //    **その日の他の試合が二重に計算され、順位表の試合数がずれる**。
  //    ⚠ 「開発時の React が effect を2回実行するだけ」で済ませないこと——
  //    `aiManager` の `setTeam(prev => …)` で交代ログと登板疲労が二重になったのと同じ型で、
  //    あのときも**冪等にして**直した。印を落とす経路に頼らず、ここで2回目を捨てる。
  //    キーは日付（`newspaperFameDateRef` と同じ書き方）。1日に采配する自チームの試合は
  //    1つなので日付で一意になり、翌日は自然にキーが変わる＝latch の掃除が要らない
  const resumedDayRef = useRef(null);
  useEffect(() => {
    if (!seasonData?._resumeDayAfterManagedGame) return;
    const d = seasonData.currentDate;
    const key = `${d?.year}-${d?.month}-${d?.day}`;
    if (resumedDayRef.current === key) return;
    resumedDayRef.current = key;
    executeSkipDay(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seasonData?._resumeDayAfterManagedGame]);

  // `opts.autoManager`: 試合前の窓で選んだ「おまかせ采配」の入／切
  const handleGameChoice = (choice, opts = {}) => {
    if (isSimulating) return;
    setShowGameChoiceModal(false);
    if (choice === 'skip') {
      const userGame = getScheduleByDate(seasonData.schedule, seasonData.currentDate)
        .find(g => !g.result && (g.home === userTeamName || g.away === userTeamName));
      setSkipNoticeGameId(userGame?.id ?? null);
      executeSkipDay(1);
    } else if (choice === 'manage') {
      // 采配モードへ移行
      const todayGames = getScheduleByDate(seasonData.schedule, seasonData.currentDate);
      const userGame = todayGames.find(g => !g.result && (g.home === userTeamName || g.away === userTeamName));
      const otherGames = todayGames.filter(g => !g.result && g.home !== userTeamName && g.away !== userTeamName);

      if (userGame && onSetupManagedGame) {
        onSetupManagedGame({
          gameId: userGame.id,
          home: userGame.home,
          away: userGame.away,
          otherGames: otherGames.map(g => ({ gameId: g.id, home: g.home, away: g.away })),
          // 試合前の窓でスタメンを決めたので、すぐ試合を始める（2つ目のスタメン画面を出さない）
          autoManager: opts.autoManager,
          startNow: true,
        });
      }
    }
  };

  // トーナメント: ユーザーの試合を開始（都市対抗 / 日本選手権 / 地域トーナメント 共用）
  const startTournamentMatch = (opponentName, opponentDef, matchInfo, opts = {}) => {
    if (!onSetupManagedGame) return;
    const oppName = opponentDef?.displayName || opponentDef?.name || opponentName;
    const isNS = matchInfo.bracketType === 'nihon_senshuken' || matchInfo.bracketType === 'nihon_senshuken_qualifier' || matchInfo.bracketType === 'nihon_senshuken_qualifier_losers';
    const isCS = matchInfo.bracketType === 'club_senshuken' || matchInfo.bracketType === 'club_senshuken_qualifier' || matchInfo.bracketType === 'club_senshuken_qualifier_losers';
    const isRT = matchInfo.bracketType === 'regional_tournament';
    const isUC = matchInfo.type === 'university_championship';
    const isMJ = matchInfo.type === 'meiji_jingu';
    const pendingMatch = {
      regionId: matchInfo.regionId,
      roundIdx: matchInfo.roundIdx,
      matchIdx: matchInfo.matchIdx,
      opponentName: oppName,
      bracketType: matchInfo.bracketType || matchInfo.type || 'main',
    };

    let updatedData;
    if (isUC) {
      updatedData = { ...seasonData, universityChampionship: { ...seasonData.universityChampionship, pendingMatch } };
    } else if (isMJ) {
      updatedData = { ...seasonData, meijiJingu: { ...seasonData.meijiJingu, pendingMatch } };
    } else if (isRT) {
      updatedData = { ...seasonData, regionalTournament: { ...seasonData.regionalTournament, pendingMatch } };
    } else if (isCS) {
      updatedData = { ...seasonData, clubSenshuken: { ...seasonData.clubSenshuken, pendingMatch } };
    } else if (isNS) {
      updatedData = { ...seasonData, nihonSenshuken: { ...seasonData.nihonSenshuken, pendingMatch } };
    } else {
      updatedData = { ...seasonData, toshitaikou: { ...seasonData.toshitaikou, pendingMatch } };
    }
    setSeasonData(updatedData);

    const prefix = isUC ? 'university_championship' : isMJ ? 'meiji_jingu' : isRT ? 'regional_tournament' : isCS ? 'club_senshuken' : isNS ? 'nihon_senshuken' : 'toshitaikou';
    onSetupManagedGame({
      gameId: `${prefix}_${matchInfo.bracketType}_${matchInfo.roundIdx}_${matchInfo.matchIdx}`,
      home: userTeamName,
      away: oppName,
      otherGames: [],
      isTournament: true,
      autoManager: opts.autoManager,
      startNow: true,
    });
  };

  return { handleProgressDate, executeSkipDay, handleGameChoice, startTournamentMatch };
}

// マウント時: 独立リーグスケジュールが古い年度のものであればリセット（セーブロード後の取りこぼし対策）
export function useResetStaleIndependentSchedules(seasonData) {
  useEffect(() => {
    if (!WORLD_DATA.initialized || !WORLD_DATA.independentLeagues) return;
    const calYear = seasonData?.currentDate?.year;
    if (!calYear) return;
    const stale = Object.values(WORLD_DATA.independentLeagues).find(ld => {
      if (!ld?.schedule?.length) return false;
      const schedYear = ld.schedule.find(g => g.date?.year)?.date?.year;
      return schedYear && schedYear < calYear;
    });
    if (stale) resetIndependentLeagueSchedules(calYear);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}
