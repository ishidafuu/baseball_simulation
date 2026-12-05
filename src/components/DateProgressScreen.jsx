import React, { useState, useMemo } from 'react';
import TutorialHint from './TutorialHint.jsx';
import { ScreenShell } from './GameUIComponents.jsx';
import { TEAMS_DATA } from '../teams-data.js';
import { remainingHeadToHead } from '../season/magicNumber.js';
import { formatDate } from '../season/seasonManager.js';
import { getScheduleByDate } from '../season/scheduleGenerator.js';
import { getModeCapabilities } from '../game/modeCapabilities.js';
import PreGameModal from './dateProgress/PreGameModal.jsx';
import NewspaperModal, { buildNewspaperData, buildTeamPageData } from './dateProgress/Newspaper.jsx';
import { KoshienNoticeModal, PhaseTransitionModal } from './dateProgress/Modals.jsx';
import { useKeyAction } from './useKeyAction.js';
// 日程画面の中身は場面ごとに dateProgress/ に分けてある。
//   日を進める処理: useDayAdvance.js（イベント判定は dayEvents.js）
//   次の試合まで: autoAdvance.js / 開発用の早送り: devFastForward.jsx / スキップした試合の結果: skipNotice.jsx
//   左列: CalendarCard.jsx（中身は calendarMonth.js）・TodaysGames.jsx・PlayerRankings.jsx
//   右列: UniversityTournaments.jsx・CorporateTournamentTabs.jsx・LeagueStandings.jsx・NewsPanels.jsx（中身は newsFeed.js）・OtherWorlds.jsx
//   窓: TournamentMatchModal.jsx・PreGameModal.jsx・Newspaper.jsx・Modals.jsx
import { getStartingPitcher } from './dateProgress/gameInfo.js';
import { useDayAdvance, useResetStaleIndependentSchedules } from './dateProgress/useDayAdvance.js';
import { useAutoAdvance } from './dateProgress/autoAdvance.js';
import { useDevFastForward, DevAdvancePanel } from './dateProgress/devFastForward.jsx';
import { useSkipNotice, SkipResultNotice } from './dateProgress/skipNotice.jsx';
import { useTournamentPanels, useTournamentAutoCollapse } from './dateProgress/tournamentPanels.js';
import { useCalendarMonth, DAY_NAMES } from './dateProgress/calendarMonth.js';
import { findTodaysTournamentMatches } from './dateProgress/todaysTournamentMatches.js';
import { useNewsFeed } from './dateProgress/newsFeed.js';
import CalendarCard from './dateProgress/CalendarCard.jsx';
import TodaysGames from './dateProgress/TodaysGames.jsx';
import PlayerRankings from './dateProgress/PlayerRankings.jsx';
import UniversityTournaments from './dateProgress/UniversityTournaments.jsx';
import CorporateTournamentTabs from './dateProgress/CorporateTournamentTabs.jsx';
import LeagueStandings from './dateProgress/LeagueStandings.jsx';
import NewsPanels from './dateProgress/NewsPanels.jsx';
import OtherWorlds from './dateProgress/OtherWorlds.jsx';
import TournamentMatchModal from './dateProgress/TournamentMatchModal.jsx';

// ⚠ フックを呼ぶ順番は、元の1つの関数だったときの effect の順番
//    （スキップの結果 → 采配後の再開 → 次の試合まで → 開発用の早送り → 独立リーグの日程の直し
//    → 大会が終わったら畳む → キー操作）に合わせてある。並べ替えないこと
const DateProgressContent = ({ seasonData, setSeasonData, onForceEvent, onSetupManagedGame, onOpenRoster }) => {
  const [selectedMonth, setSelectedMonth] = useState(seasonData?.currentDate?.month || 4);
  const [isSimulating, setIsSimulating] = useState(false);
  const [showGameChoiceModal, setShowGameChoiceModal] = useState(false);  // 試合選択モーダル
  const [rankingLeague, setRankingLeague] = useState('all');
  const panels = useTournamentPanels(seasonData);
  const [isGeneratingTournament, setIsGeneratingTournament] = useState(false); // 作っている大会の名前（文字）か false
  const [koshienNotice, setKoshienNotice] = useState(null);   // 夏の甲子園の結果ダイアログ
  const [skipNoticeGameId, setSkipNoticeGameId] = useSkipNotice();
  const [watchTick, setWatchTick] = useState(0);              // 注目リスト更新の再描画トリガー
  const [showTournamentMatchModal, setShowTournamentMatchModal] = useState(null);
  const [scoutReportNotifications, setScoutReportNotifications] = useState([]);
  const [showNewspaper, setShowNewspaper] = useState(false);
  const [pendingPhaseEvent, setPendingPhaseEvent] = useState(null);
  const newspaperFameDateRef = React.useRef(null);

  const userTeamName = Object.keys(TEAMS_DATA || {})[0] || 'チームA';
  const modeCapabilities = getModeCapabilities(seasonData.settings);
  const isCorporate = modeCapabilities.corporate;
  const isUniversity = modeCapabilities.university;
  const currentPhase = seasonData.phase || 'off_season';
  const currentDate = seasonData.currentDate || { month: 4, day: 1, year: 1 };

  const { handleProgressDate, executeSkipDay, handleGameChoice, startTournamentMatch } = useDayAdvance({
    seasonData, setSeasonData, onForceEvent, onSetupManagedGame,
    userTeamName, isUniversity, currentPhase, selectedMonth, setSelectedMonth,
    isSimulating, setIsSimulating, setShowGameChoiceModal, setShowTournamentMatchModal,
    setPendingPhaseEvent, setKoshienNotice, setIsGeneratingTournament,
    setSelectedRegionTab: panels.setSelectedRegionTab,
    setScoutReportNotifications, setSkipNoticeGameId,
  });

  const { nextUserGame, daysToNextGame, autoAdvanceLeft, startAutoAdvance } = useAutoAdvance({
    seasonData, userTeamName, isSimulating, handleProgressDate,
    modalOpen: !!(showGameChoiceModal || showTournamentMatchModal || pendingPhaseEvent || koshienNotice || showNewspaper),
  });

  const { devToolsEnabled, devLeft, setDevLeft, startDevAdvance } = useDevFastForward({
    seasonData, isSimulating, isGeneratingTournament, handleProgressDate, handleGameChoice,
    showGameChoiceModal, showTournamentMatchModal, pendingPhaseEvent, koshienNotice, setKoshienNotice,
  });

  useResetStaleIndependentSchedules(seasonData);
  useTournamentAutoCollapse(seasonData, panels);

  const { year, todayDow, calendarCells, monthlyStats, calendarLabel } = useCalendarMonth({
    seasonData, selectedMonth, userTeamName, isCorporate, isUniversity,
  });

  const todaysGames = getScheduleByDate(seasonData.schedule, seasonData.currentDate);

  // ⚠ **「次の自チーム戦まであと何日」は撤去済み**（`nextUserGame`）。
  //    先頭の進行バーの中にあったが、バーごと撤去した。カレンダーは自チームの試合日を
  //    青、自チームのトーナメントを黄で塗っているので、**同じことが絵で分かる**。
  //    ⚠ データを作る `useMemo` も併せて消してある——描画されない state を残さない。

  // ⚠ **「昨日の結果」は撤去済み**（日程進行が縦に長くなりすぎたため）。
  //    `simulateScheduledGamesOnDate` の戻り値が一度も描画されていなかったのを直した機能で、
  //    データは `seasonData.results`（リーグ戦）＋ 各ブラケットの日付走査
  //    （トーナメント。社会人はリーグ戦を持たないのでこちらが本体）で作っていた。
  //    ⚠ **宣言だけ残さないこと**——描画されない state はこの作品が繰り返し踏んだ defect。
  //    復活させるなら git 履歴から戻し、**縦を増やさない置き方**にすること
  //    （⚠ かつてここに「進行バーの中に1行」と書いてあったが、**その進行バーも撤去した**。
  //    折りたたみか、カレンダーの「本日の試合」欄に畳むことになる）。

  // 今日のトーナメント試合を取得（「本日の対戦」欄に表示するため）
  const todaysTournamentMatches = useMemo(() => findTodaysTournamentMatches(seasonData, userTeamName),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [seasonData.toshitaikou, seasonData.nihonSenshuken, seasonData.clubSenshuken, seasonData.regionalTournament, seasonData.currentDate, userTeamName]);

  // ⚠ **「本日の自チームの予定」は撤去済み**（`todaysUserMatch`）。進行バーの中にあったが、
  //    下の「本日の試合」欄が同じ内容をカードで出しており**二重だった**。
  //    ⚠ データを作る `useMemo` も併せて消してある——描画されない state を残さない。

  const totalGames = seasonData?.settings?.gamesPerSeason || 60;
  const standings = seasonData.standings || [];
  // 順位表の「M」用。残りの直接対決の数（日程が変わった時だけ数え直す）
  const headToHeadLeft = useMemo(() => remainingHeadToHead(seasonData?.schedule), [seasonData?.schedule]);

  const leagueFormat = seasonData?.settings?.leagueFormat || 'single';
  const isTwoLeague = leagueFormat === 'two';
  const teamNamesList = seasonData?.settings?.teamNames || [];
  const leagueNamesList = seasonData?.settings?.leagueNames || ['リーグ1', 'リーグ2'];
  const halfTeams = Math.floor((seasonData?.settings?.teamsCount || 4) / 2);
  const league1Teams = isTwoLeague ? teamNamesList.slice(0, halfTeams) : [];
  const league2Teams = isTwoLeague ? teamNamesList.slice(halfTeams) : [];

  const { newsFeed, attentionNotes } = useNewsFeed({
    seasonData, userTeamName, scoutReportNotifications, nextUserGame, isUniversity,
  });

  // キー操作: Space / Enter で「1日進める」（ボタンを押すのと同じ。UI点検 S4）。
  // この画面の窓（試合前・大会の試合・フェーズ移行・甲子園の結果・スポーツ新聞）が開いている間と、
  // 進めている途中（次の試合まで・開発用の早送り）は効かない
  const keyBlocked = isSimulating || autoAdvanceLeft > 0 || devLeft > 0 || isGeneratingTournament
    || showGameChoiceModal || !!showTournamentMatchModal || !!pendingPhaseEvent || !!koshienNotice || showNewspaper;
  useKeyAction((e) => {
    if (e.key !== ' ' && e.key !== 'Enter') return false;
    handleProgressDate(1);
    return true;
  }, !keyBlocked);

  // スポーツ新聞モーダル用のデータ生成
  // 紙面のデータ作りと描画は dateProgress/Newspaper.jsx へ抽出した（合計409行）
  const newspaperData = useMemo(
    () => (showNewspaper ? buildNewspaperData(seasonData, userTeamName, newspaperFameDateRef) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [showNewspaper, seasonData.results?.length, seasonData.currentDate?.day]);
  // 1面（自チーム）の材料。読むだけなので開いている間だけ作る
  const newspaperTeamData = useMemo(
    () => (showNewspaper ? buildTeamPageData(seasonData, userTeamName, getStartingPitcher) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [showNewspaper, seasonData.schedule, seasonData.standings, seasonData.currentDate?.day]);

  // ユーザーチームの成績取得
  if (isGeneratingTournament) {
    return (
      <div className="p-3 min-h-screen flex items-center justify-center" data-testid="tournament-generating">
        <div className="text-center">
          <div className="text-4xl mb-4">⚾</div>
          {/* isGeneratingTournament は作っている大会の名前（dayEvents.js が渡す。false で閉じる）。
              画面検査（lib/singleplayer.mjs の devIdle）は data-testid でこの画面を待つ */}
          <div className="text-ink text-xl font-bold mb-2">{typeof isGeneratingTournament === 'string' ? isGeneratingTournament : '大会'}を準備中...</div>
          <div className="text-ink-sub text-sm">トーナメントの組み合わせを作っています</div>
          <div className="mt-4 w-48 h-1 bg-gray-700 rounded-full mx-auto overflow-hidden">
            <div className="h-full bg-blue-500 rounded-full animate-pulse" style={{width: '70%'}}></div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <ScreenShell>
      <TutorialHint id="dateprogress-intro" title="シーズンの進め方">
        ここが基本画面です。カレンダー右上の<b className="text-cyan-200">「1日進める」</b>で1日進み、試合が自動で消化されて順位表・成績が更新されます。<b className="text-cyan-200">「次の試合まで」</b>を押すと、自分の試合の直前まで1日ずつまとめて進みます。自分の試合は采配してプレイすることもできます。サイドバーから編成・チーム・成績などへ移動できます。
      </TutorialHint>

      {/* ⚠ **画面の先頭にあった進行バーは撤去した**（日付＋本日の予定＋次の自チーム戦＋
          「▶ 1日進める」を1本に畳んだ帯）。日程進行が縦に長かったので、
          **持っていた4つの情報がどれも他の場所と重複していた**ことを理由に外してある:
          日付 → カレンダーの見出しへ統合 / 本日の予定 → 下の「本日の試合」欄 /
          次の自チーム戦 → カレンダーの色分け（自チーム戦=青・自トーナメント=黄）/
          1日進める → サイドバーの「日程進行」の再クリック（`onActiveClick`）。
          ⚠ このうち**「1日進める」だけは置き場所を戻した**。サイドバーの再クリックは
          押せると分かる手がかりが無く、「一番よく押す操作に押す場所が無い」状態だったため。
          帯は復活させず、**カレンダーの見出し行**（月送りの ◀▶ の隣）に置いてある
          ＝縦は1pxも増えない。この帯は実測66px使っていた。
          ⚠ サイドバーの再クリックで1日進む経路は**外した**。開いている項目を押し直すと
          黙って日が進み、間の試合も取り消せなかったため。 */}
      {/* ⚠ **「昨日の結果」パネルはここにあったが、日程進行が縦に長くなりすぎたため撤去した**。
          押した手応えを返すのが役目だったので、消したことで
          「押しても何が起きたか画面に返らない」が部分的に戻っている。
          復活させるなら**縦を増やさない置き方**（折りたたみ、または「本日の試合」欄の中）にすること。
          ⚠ 置き場所として挙げていた進行バーも、その後撤去した（すぐ上の注記）。
          データを作る useMemo も併せて撤去済み（描画されない state を残さないため）。 */}
      {/* 2カラムレイアウト: 左にカレンダー+本日の試合、右に順位表 */}
      <div className="flex gap-3">
        {/* 左カラム: カレンダー＋本日の試合 */}
        <div className="w-[800px] shrink-0">
          <CalendarCard
            seasonData={seasonData}
            selectedMonth={selectedMonth}
            setSelectedMonth={setSelectedMonth}
            todayDow={todayDow}
            dayNames={DAY_NAMES}
            monthlyStats={monthlyStats}
            calendarCells={calendarCells}
            calendarLabel={calendarLabel}
            userTeamName={userTeamName}
            isTwoLeague={isTwoLeague}
            league1Teams={league1Teams}
            league2Teams={league2Teams}
            isSimulating={isSimulating}
            autoAdvanceLeft={autoAdvanceLeft}
            daysToNextGame={daysToNextGame}
            startAutoAdvance={startAutoAdvance}
            handleProgressDate={handleProgressDate}
          />

          {/* 本日の対戦 */}
          <TodaysGames
            seasonData={seasonData}
            userTeamName={userTeamName}
            todaysGames={todaysGames}
            todaysTournamentMatches={todaysTournamentMatches}
            isTwoLeague={isTwoLeague}
            league1Teams={league1Teams}
            league2Teams={league2Teams}
            setShowTournamentMatchModal={setShowTournamentMatchModal}
          />

          {/* 個人成績ランキング */}
          <PlayerRankings
            seasonData={seasonData}
            standings={standings}
            userTeamName={userTeamName}
            totalGames={totalGames}
            isTwoLeague={isTwoLeague}
            league1Teams={league1Teams}
            league2Teams={league2Teams}
            leagueNamesList={leagueNamesList}
            rankingLeague={rankingLeague}
            setRankingLeague={setRankingLeague}
          />
        </div>

        {/* 右カラム: 順位表 or トーナメント */}
        <div className="flex-1 min-w-[420px]">
          {/* 大学モード: トーナメント表示（順位表は共通のものを使用） */}
          {seasonData.settings?.universityMode && (
            <UniversityTournaments
              seasonData={seasonData}
              userTeamName={userTeamName}
              showUcTournament={panels.showUcTournament}
              setShowUcTournament={panels.setShowUcTournament}
              showMjTournament={panels.showMjTournament}
              setShowMjTournament={panels.setShowMjTournament}
            />
          )}
          {isCorporate ? (
            <CorporateTournamentTabs
              seasonData={seasonData}
              userTeamName={userTeamName}
              activeTournamentTab={panels.activeTournamentTab}
              setActiveTournamentTab={panels.setActiveTournamentTab}
              selectedRegionTab={panels.selectedRegionTab}
              setSelectedRegionTab={panels.setSelectedRegionTab}
              selectedBracketTab={panels.selectedBracketTab}
              setSelectedBracketTab={panels.setSelectedBracketTab}
              selectedRtRegionTab={panels.selectedRtRegionTab}
              setSelectedRtRegionTab={panels.setSelectedRtRegionTab}
            />
          ) : (
            <LeagueStandings
              seasonData={seasonData}
              currentDate={currentDate}
              standings={standings}
              userTeamName={userTeamName}
              totalGames={totalGames}
              headToHeadLeft={headToHeadLeft}
              isTwoLeague={isTwoLeague}
              league1Teams={league1Teams}
              league2Teams={league2Teams}
              leagueNamesList={leagueNamesList}
              uniStandingsTab={panels.uniStandingsTab}
              setUniStandingsTab={panels.setUniStandingsTab}
            />
          )}

          <NewsPanels
            seasonData={seasonData}
            newsFeed={newsFeed}
            attentionNotes={attentionNotes}
            setShowNewspaper={setShowNewspaper}
            onOpenRoster={onOpenRoster}
          />

          {/* 独立リーグ・大学リーグ・社会人の大会。自分のモードのものだけ開き、ほかは「ほかの球界」に畳む */}
          <OtherWorlds
            seasonData={seasonData}
            userTeamName={userTeamName}
            modeCapabilities={modeCapabilities}
            isCorporate={isCorporate}
            isUniversity={isUniversity}
            showOtherLeagues={panels.showOtherLeagues}
            setShowOtherLeagues={panels.setShowOtherLeagues}
            showUniversityLeagues={panels.showUniversityLeagues}
            setShowUniversityLeagues={panels.setShowUniversityLeagues}
            expandedUniLeagues={panels.expandedUniLeagues}
            setExpandedUniLeagues={panels.setExpandedUniLeagues}
            showCorporateTournaments={panels.showCorporateTournaments}
            setShowCorporateTournaments={panels.setShowCorporateTournaments}
            expandedCorpTournaments={panels.expandedCorpTournaments}
            setExpandedCorpTournaments={panels.setExpandedCorpTournaments}
            uniRtRegionTab={panels.uniRtRegionTab}
            setUniRtRegionTab={panels.setUniRtRegionTab}
            showOtherWorlds={panels.showOtherWorlds}
            setShowOtherWorlds={panels.setShowOtherWorlds}
          />
        </div>
      </div>

      {/* トーナメント試合モーダル */}
      {showTournamentMatchModal && (
        <TournamentMatchModal
          showTournamentMatchModal={showTournamentMatchModal}
          setShowTournamentMatchModal={setShowTournamentMatchModal}
          seasonData={seasonData}
          setSeasonData={setSeasonData}
          userTeamName={userTeamName}
          startTournamentMatch={startTournamentMatch}
          executeSkipDay={executeSkipDay}
        />
      )}

      {/* スポーツ新聞モーダル */}
      {showNewspaper && newspaperData && (
        <NewspaperModal data={newspaperData} teamData={newspaperTeamData} seasonData={seasonData} onClose={() => setShowNewspaper(false)} />
      )}

      {/* スキップした試合の結果（8秒で消える） */}
      <SkipResultNotice
        seasonData={seasonData}
        userTeamName={userTeamName}
        skipNoticeGameId={skipNoticeGameId}
        setSkipNoticeGameId={setSkipNoticeGameId}
      />

      {/* 試合選択モーダル */}
      {showGameChoiceModal && <PreGameModal
        seasonData={seasonData}
        userTeamName={userTeamName}
        formatDate={formatDate}
        getStartingPitcher={getStartingPitcher}
        handleGameChoice={handleGameChoice}
        setShowGameChoiceModal={setShowGameChoiceModal}
      />}

      {/* 夏の甲子園の結果。操作はできないが、ここで見た選手がスカウト・ドラフトに繋がる */}
      <KoshienNoticeModal
        notice={koshienNotice}
        year={year}
        gameYear={seasonData?.settings?.year || 1}
        watchTick={watchTick}
        onClose={() => setKoshienNotice(null)}
        onWatchChange={() => setWatchTick(t => t + 1)} />
      {/* フェーズ移行確認モーダル */}
      <PhaseTransitionModal
        event={pendingPhaseEvent}
        onClose={() => setPendingPhaseEvent(null)}
        onProceed={(evt) => {
          setPendingPhaseEvent(null);
          setSeasonData(prev => (prev?.pendingPhaseEvent ? { ...prev, pendingPhaseEvent: null } : prev));
          if (onForceEvent) onForceEvent(evt);
        }} />
      {devToolsEnabled && (
        <DevAdvancePanel devLeft={devLeft} setDevLeft={setDevLeft} startDevAdvance={startDevAdvance} isSimulating={isSimulating} />
      )}
    </ScreenShell>
  );
};

const DateProgressScreen = (props) => props.seasonData
  ? <DateProgressContent {...props} />
  : <div className="p-8 text-white">読み込み中...</div>;

export default DateProgressScreen;
