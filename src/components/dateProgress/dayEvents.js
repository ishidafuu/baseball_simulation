// 1日進めた後のイベント判定（フェーズ移行・大会の組み合わせ作り・甲子園・大学の入替戦など）。
// DateProgressScreen.jsx の `checkAndTriggerEvents` を切り出した。呼ぶのは `useDayAdvance.js` の
// `executeSkipDay` だけ。画面の state を触る所（setSeasonData・ダイアログ）は `ctx` で受け取る。
import { generateBackgroundTournaments } from '../../game/backgroundProgression.js';
import { TEAMS_DATA } from '../../teams-data.js';
import { SEASON_PHASES, getNPBDraftDay, getPlayoffChampion } from '../../season/seasonManager.js';
import { handlePhaseTransition } from '../../season/dateProgression.js';
import { getModeCapabilities } from '../../game/modeCapabilities.js';
import { generateToshitaikou, createMainTournament, generateNihonSenshuken, generateClubSenshuken, createSenshukenMainTournament, generateRegionalTournament } from '../../corporate/toshitaikou.js';
import { generateGrandChampionship, autoPlayGrandChampionship, processSpringPromotionRelegation, regenerateFallSchedules } from '../../corporate/parallelWorldManager.js';
import { getUserFallSchedule } from '../../university/universityInit.js';
import { generateAprilHighSchoolClass } from '../../season/yearProgressionSystem.js';
import { simulateKoshien } from '../../season/koshien.js';
import { seedInitialUniversityClasses } from '../../season/universityPool.js';
import { WORLD_DATA } from '../../corporate/worldData.js';
import { initUniversityScoutList } from '../../university/universityScout.js';
import { generateUniversityChampionship, generateMeijiJinguTournament, simulateUniversityTournamentOnDate } from '../../university/universityTournament.js';

// フェーズ移行イベントの表示名（確認ダイアログ）
export const PHASE_EVENT_INFO = {
  draft: { label: 'ドラフト会議', desc: 'NPBドラフト会議が始まります。チームの有力選手が指名される可能性があります。' },
  contract: { label: '契約更改', desc: '選手との契約更改を行います。戦力外通告もこのフェーズで実施します。' },
  corporate_departure: { label: '退団処理', desc: '引退・戦力外の選手が退団します。' },
  corporate_scout: { label: 'スカウト入団', desc: '新戦力のスカウト・獲得を行います。' },
  club_recruit: { label: 'クラブ補強', desc: '新メンバーの獲得を行います。' },
  tryout: { label: 'トライアウト', desc: '新戦力の獲得のためトライアウトを実施します。' },
  university_scout: { label: 'スポーツ推薦', desc: '推薦スカウトの最終決定を行います。' },
  budget_settlement: { label: '予算決算', desc: '今シーズンの収支を確定します。' },
  offseason: { label: 'オフシーズン', desc: 'シーズンが終了しました。表彰・引退・進路決定を行います。' },
};

// 戻り値は次に保存する seasonData。null はフェーズ移行の確認を出した（`setSeasonData` は済ませてある）。
// `ctx.seasonData` は進める前の日の seasonData（画面が持っていたもの）、`ctx.isUniversity` はその設定から決めた値。
export function checkAndTriggerEvents(ctx, oldData, newData) {
  const {
    seasonData, setSeasonData, userTeamName, isUniversity, onForceEvent,
    setKoshienNotice, setIsGeneratingTournament, setSelectedRegionTab, setPendingPhaseEvent,
  } = ctx;
  // 大学プールの初期化。従来はセーブのロード時にしか呼ばれておらず、
  // 新規ゲームでは在学生が1人も居ないまま進行していた（新聞の大学欄が空になる）。
  // 中身があれば即座に return する冪等な関数なので、毎回呼んで構わない。
  seedInitialUniversityClasses(newData.settings?.year || seasonData?.year || 1);

  const oldPhase = oldData.phase;
  const newPhase = newData.phase;
  if (oldPhase !== newPhase) {
    newData = handlePhaseTransition(newData, newPhase);
  }
  const { month, day } = newData.currentDate;
  const capabilities = getModeCapabilities(newData.settings);
  const isCorporate = capabilities.corporate;

  // 4月1日: 高校3年生を生成
  if (month === 4 && day <= 3 && !newData._highSchoolGenerated) {
    const gameYear = newData.settings?.year || seasonData?.year || 1;
    generateAprilHighSchoolClass(gameYear);
    newData = { ...newData, _highSchoolGenerated: true };
    if (isUniversity) {
      const userTeam = TEAMS_DATA[userTeamName];
      const uniRank = userTeam?.universityData?.rank || 'C';
      const list = initUniversityScoutList(userTeam, uniRank);
      WORLD_DATA._universityScout = { candidates: list, recruited: [], initialized: true };
    }
  }

  // 8月中旬: 夏の甲子園。操作はできないが、スカウト対象の高校生に知名度が付く
  if (month === 8 && day >= 15 && !newData._koshienDone) {
    const gameYear = newData.settings?.year || seasonData?.year || 1;
    const kou = simulateKoshien(gameYear);
    newData = { ...newData, _koshienDone: true };
    if (kou) setKoshienNotice(kou);
  }

  if (isCorporate && month >= 5 && !newData.toshitaikou?.generated) {
    setSeasonData(newData);
    setIsGeneratingTournament('都市対抗の地区予選');
    setTimeout(() => {
      const calYear = newData.currentDate.year;
      const seeds = newData.tournamentSeeds || null;
      const tournament = generateToshitaikou({ userTeamName, calendarYear: calYear, seeds });
      const updated = { ...newData, toshitaikou: { ...tournament, generated: true, qualifiersDone: false, mainDone: false } };
      if (tournament.userRegionId) setSelectedRegionTab(tournament.userRegionId);
      setSeasonData(updated);
      setIsGeneratingTournament(false);
    }, 50);
    return newData;
  }

  if (isCorporate && month >= 7 && newData.toshitaikou?.qualifiersDone && !newData.toshitaikou?.mainDone && !newData.toshitaikou?.mainTournament) {
    setSeasonData(newData);
    setIsGeneratingTournament('都市対抗の本戦');
    setTimeout(() => {
      const td = newData.toshitaikou;
      const prevChamp = td.prevChampion || newData.prevToshitaikouChampion || null;
      const calYear = newData.currentDate.year;
      const mainSeeds = newData.tournamentSeeds?.toshitaikouMain || null;
      const mainTournament = createMainTournament(td.qualifiers, prevChamp, calYear, mainSeeds);
      const updated = { ...newData, toshitaikou: { ...td, mainTournament, mainDone: false } };
      setSeasonData(updated);
      setIsGeneratingTournament(false);
    }, 50);
    return newData;
  }

  // 地域トーナメント（4〜5月、各地域16チーム）
  if (isCorporate && month >= 4 && !newData.regionalTournament?.generated) {
    setSeasonData(newData);
    setIsGeneratingTournament('地域トーナメント');
    setTimeout(() => {
      const calYear = newData.currentDate.year;
      const rtSeeds = newData.tournamentSeeds || null;
      const rt = generateRegionalTournament({ userTeamName, calendarYear: calYear, seeds: rtSeeds });
      const updated = { ...newData, regionalTournament: { ...rt, generated: true } };
      setSeasonData(updated);
      setIsGeneratingTournament(false);
    }, 50);
    return newData;
  }

  // 日本選手権（企業）＋全日本クラブ野球選手権（クラブ）（9月予選、10月本戦）
  if (isCorporate && month >= 9 && !newData.nihonSenshuken?.generated) {
    setSeasonData(newData);
    setIsGeneratingTournament('日本選手権・クラブ選手権の地区予選');
    setTimeout(() => {
      const calYear = newData.currentDate.year;
      const nsSeeds = newData.tournamentSeeds || null;
      const ns = generateNihonSenshuken({ userTeamName, calendarYear: calYear, seeds: nsSeeds });
      const cs = generateClubSenshuken({ userTeamName, calendarYear: calYear, seeds: nsSeeds });
      const updated = {
        ...newData,
        nihonSenshuken: { ...ns, generated: true },
        clubSenshuken: { ...cs, generated: true },
      };
      setSeasonData(updated);
      setIsGeneratingTournament(false);
    }, 50);
    return newData;
  }

  // 日本選手権: 予選終了 → 本戦生成
  if (isCorporate && newData.nihonSenshuken?.generated && newData.nihonSenshuken.phase === 'qualifiers_done' && !newData.nihonSenshuken.mainTournament) {
    setSeasonData(newData);
    setIsGeneratingTournament('日本選手権の本戦');
    setTimeout(() => {
      const ns = newData.nihonSenshuken;
      const calYear = newData.currentDate.year;
      const nsMainSeeds = newData.tournamentSeeds?.senshukenMain || null;
      const mainTournament = createSenshukenMainTournament(ns.qualifiers, calYear, 'corporate', nsMainSeeds);
      const updated = { ...newData, nihonSenshuken: { ...ns, mainTournament, phase: 'main' } };
      setSeasonData(updated);
      setIsGeneratingTournament(false);
    }, 50);
    return newData;
  }

  // クラブ選手権: 予選終了 → 本戦生成
  if (isCorporate && newData.clubSenshuken?.generated && newData.clubSenshuken.phase === 'qualifiers_done' && !newData.clubSenshuken.mainTournament) {
    setSeasonData(newData);
    setIsGeneratingTournament('クラブ選手権の本戦');
    setTimeout(() => {
      const cs = newData.clubSenshuken;
      const calYear = newData.currentDate.year;
      const csMainSeeds = newData.tournamentSeeds?.clubMain || null;
      const mainTournament = createSenshukenMainTournament(cs.qualifiers, calYear, 'club', csMainSeeds);
      const updated = { ...newData, clubSenshuken: { ...cs, mainTournament, phase: 'main' } };
      setSeasonData(updated);
      setIsGeneratingTournament(false);
    }, 50);
    return newData;
  }

  if (!isCorporate) generateBackgroundTournaments(newData.currentDate);

  // 独立リーグの優勝決定シリーズが終わってから全国大会を開催する。
  const playoffGames = newData.schedule.filter(game => game.phase === SEASON_PHASES.PLAYOFFS);
  const playoffChampion = getPlayoffChampion(newData.schedule);
  if (capabilities.grandChampionship && WORLD_DATA.initialized
    && (month > 10 || (month === 10 && day >= 21))
    && (playoffGames.length === 0 || playoffChampion)
    && !newData.grandChampionship?.generated) {
    const gc = generateGrandChampionship(
      WORLD_DATA.userLeagueId,
      newData.standings,
      newData.settings,
      newData.year,
      playoffChampion
    );
    if (gc) {
      autoPlayGrandChampionship(gc);
      newData = { ...newData, grandChampionship: gc };
    }
  }

  // 大学モード: 夏季合宿（8月20日）
  if (isUniversity && month === 8 && day >= 20 && !newData.summerCampDone) {
    setSeasonData(newData);
    if (onForceEvent) onForceEvent('summer_camp');
    return newData;
  }

  // 大学モード: 9月突入 → 春季入替戦＋秋季スケジュール再生成
  if (isUniversity && month >= 9 && !newData.springPromotionDone && WORLD_DATA.universityLeagues) {
    const uniInfo = WORLD_DATA.universityLeague;
    const userRegionId = uniInfo?.userRegion;
    const userDiv = uniInfo?.userDivision || 1;
    const hasDivisions = (uniInfo?.numDivisions || 1) >= 2;
    const league = WORLD_DATA.universityLeagues?.[userRegionId];
    // ユーザーの春季順位をWORLD_DATAに同期してspring.done=trueにセット
    if (league) {
      const springObj = league.spring;
      if (springObj) {
        const rows = newData.standings.map(s => ({
          team: s.team, wins: s.wins || 0, losses: s.losses || 0,
          draws: s.draws || 0, winRate: s.winRate || 0, gamesPlayed: s.gamesPlayed || 0,
        }));
        if (hasDivisions) springObj[`standings${userDiv}`] = rows;
        else springObj.standings = rows;
        springObj.done = true;
      }
    }
    // 全リーグ春季入替戦 → 全リーグ秋季スケジュール再生成
    processSpringPromotionRelegation();
    regenerateFallSchedules(newData.currentDate.year);
    // ユーザーのseasonData.scheduleの秋季ゲームを新divTeamsで差し替え
    if (userRegionId) {
      const fallGames = getUserFallSchedule(userRegionId);
      const springGames = newData.schedule.filter(g => g.season !== 'fall');
      const nextId = springGames.length;
      const newFallGames = fallGames.map((g, i) => ({ ...g, id: nextId + i }));
      // processSpringPromotionRelegation後の新部のチームリストで秋季順位表を初期化
      const newLeagueTeams = WORLD_DATA.universityLeague?.leagueTeams;
      const fallStandingsInit = newLeagueTeams
        ? newLeagueTeams.map(t => ({ team: t, wins: 0, losses: 0, draws: 0, winRate: 0, gamesPlayed: 0 }))
        : newData.standings.map(s => ({ team: s.team, wins: 0, losses: 0, draws: 0, winRate: 0, gamesPlayed: 0 }));
      newData = {
        ...newData,
        schedule: [...springGames, ...newFallGames],
        springPromotionDone: true,
        springStandings: newData.standings.map(s => ({ ...s })),
        standings: fallStandingsInit,
      };
    } else {
      newData = { ...newData, springPromotionDone: true };
    }
  }

  // 大学モード: 全日本大学野球選手権大会（6月）
  if (isUniversity && month === 6 && day >= 5 && !newData.universityChampionship?.generated) {
    const calYear = newData.currentDate.year;
    const tournament = generateUniversityChampionship(newData, calYear);
    if (tournament) {
      if (tournament.userQualified) {
        newData = { ...newData, universityChampionship: { ...tournament, generated: true } };
        setSeasonData(newData);
        return newData;
      } else {
        newData = { ...newData, universityChampionship: { ...tournament, generated: true } };
      }
    }
  }

  // 大学モード: 明治神宮野球大会（11月）
  if (isUniversity && month === 11 && day >= 5 && !newData.meijiJingu?.generated) {
    const calYear = newData.currentDate.year;
    const tournament = generateMeijiJinguTournament(newData, calYear);
    if (tournament) {
      if (tournament.userQualified) {
        newData = { ...newData, meijiJingu: { ...tournament, generated: true } };
        setSeasonData(newData);
        return newData;
      } else {
        newData = { ...newData, meijiJingu: { ...tournament, generated: true } };
      }
    }
  }

  // 大学モード: トーナメント日付ベース進行
  if (isUniversity) {
    if (newData.universityChampionship?.generated && newData.universityChampionship.phase !== 'done') {
      const uc = JSON.parse(JSON.stringify(newData.universityChampionship));
      simulateUniversityTournamentOnDate(uc, newData.currentDate, userTeamName);
      newData = { ...newData, universityChampionship: uc };
    }
    if (newData.meijiJingu?.generated && newData.meijiJingu.phase !== 'done') {
      const mj = JSON.parse(JSON.stringify(newData.meijiJingu));
      simulateUniversityTournamentOnDate(mj, newData.currentDate, userTeamName);
      newData = { ...newData, meijiJingu: mj };
    }
  }

  const triggerPhaseEvent = (data, eventType) => {
    // ⚠ **未処理のイベントを seasonData に残す**。イベントは「その日ちょうど」でしか
    //    発火しない（`day === 9` 等）ので、確認ダイアログを「キャンセル」してから
    //    日付を進めると、その年のドラフト・契約更改・トライアウト・推薦確定が丸ごと飛んでいた。
    //    残しておけば `handleProgressDate` がダイアログを出し直す（セーブ→ロードでも残る）
    data = { ...data, pendingPhaseEvent: eventType };
    setSeasonData(data);
    const info = PHASE_EVENT_INFO[eventType];
    setPendingPhaseEvent({ eventType, label: info?.label || eventType, desc: info?.desc || '', data });
    return null;
  };

  if (month === 10 && day === getNPBDraftDay(newData.currentDate.year) && newPhase === SEASON_PHASES.DRAFT) {
    return triggerPhaseEvent(newData, 'draft');
  }
  if (month === 11 && day === 9 && newPhase === SEASON_PHASES.CONTRACT) {
    if (isUniversity) {
      // 大学モード: 契約更改なし → オフシーズンへ直行
    } else {
      return triggerPhaseEvent(newData, isCorporate ? 'corporate_departure' : 'contract');
    }
  }
  if (month === 11 && day === 10 && !isUniversity && newPhase === SEASON_PHASES.TRYOUT) {
    const isClub = seasonData?.settings?.clubMode;
    return triggerPhaseEvent(newData, isCorporate ? (isClub ? 'club_recruit' : 'corporate_scout') : 'tryout');
  }
  if (month === 11 && day === 29 && isUniversity) {
    return triggerPhaseEvent(newData, 'university_scout');
  }
  if (month === 11 && day === 30 && isCorporate && !seasonData?.settings?.clubMode) {
    return triggerPhaseEvent(newData, 'budget_settlement');
  }
  if (month >= 12 || (month === 11 && day >= 30)) {
    newData = { ...newData, phase: SEASON_PHASES.OFF_SEASON };
    return triggerPhaseEvent(newData, 'offseason');
  }
  return newData;
}
