// 大会の自分の試合の前の窓（都市対抗・日本選手権・クラブ選手権・地域トーナメント・大学の大会）。
// 采配するか、おまかせ（結果だけ決めて1日進める）かを選ぶ。DateProgressScreen.jsx から切り出した。
import PreGameModal from './PreGameModal.jsx';
import { formatDate } from '../../season/seasonManager.js';
import { getRoundName, simulateQuickMatch, recordResult as recordTournamentResult } from '../../corporate/toshitaikou.js';
import { getStartingPitcher } from './gameInfo.js';

const TournamentMatchModal = ({ showTournamentMatchModal, setShowTournamentMatchModal, seasonData, setSeasonData, userTeamName, startTournamentMatch, executeSkipDay }) => {
  const tm = showTournamentMatchModal;
  const oppName = tm.match.team1 === userTeamName ? tm.match.team2 : tm.match.team1;
  const isNsType = tm.bracketType === 'nihon_senshuken' || tm.bracketType === 'nihon_senshuken_qualifier' || tm.bracketType === 'nihon_senshuken_qualifier_losers';
  const isCsType = tm.bracketType === 'club_senshuken' || tm.bracketType === 'club_senshuken_qualifier' || tm.bracketType === 'club_senshuken_qualifier_losers';
  const isRtType = tm.bracketType === 'regional_tournament';
  const isUcType = tm.type === 'university_championship';
  const isMjType = tm.type === 'meiji_jingu';
  const td = seasonData.toshitaikou;
  const ns = seasonData.nihonSenshuken;
  const cs = seasonData.clubSenshuken;
  const rt = seasonData.regionalTournament;
  let oppDef, bracket, modalTitle, modalSubtitle;

  if (isUcType || isMjType) {
    const source = isUcType ? seasonData.universityChampionship : seasonData.meijiJingu;
    oppDef = source?.teamDefsMap?.[oppName];
    bracket = source?.bracket;
    modalTitle = isUcType ? '全日本大学野球選手権大会' : '明治神宮野球大会';
    const roundName = bracket ? getRoundName(bracket, tm.roundIdx) : '';
    modalSubtitle = roundName;
  } else if (isRtType) {
    const region = rt?.brackets?.[tm.regionId];
    oppDef = region?.teamDefsMap?.[oppName];
    bracket = region?.bracket;
    modalTitle = '地域トーナメント';
    const roundName = bracket ? getRoundName(bracket, tm.roundIdx) : '';
    modalSubtitle = `${region?.regionName || ''} - ${roundName}`;
  } else if (isNsType || isCsType) {
    const source = isCsType ? cs : ns;
    const srcQ = source?.qualifiers?.[tm.regionId];
    const mainBt = isCsType ? 'club_senshuken' : 'nihon_senshuken';
    if (tm.bracketType === mainBt) {
      oppDef = source?.mainTournament?.teamDefsMap?.[oppName];
      bracket = source?.mainTournament?.bracket;
    } else if (tm.bracketType.includes('losers')) {
      oppDef = srcQ?.teamDefsMap?.[oppName];
      bracket = srcQ?.losersBracket;
    } else {
      oppDef = srcQ?.teamDefsMap?.[oppName];
      bracket = srcQ?.mainBracket;
    }
    modalTitle = isCsType ? '全日本クラブ野球選手権' : '日本選手権大会';
    const roundName = bracket ? getRoundName(bracket, tm.roundIdx) : '';
    if (tm.bracketType === mainBt) {
      modalSubtitle = `本戦 - ${roundName}`;
    } else {
      modalSubtitle = `地区予選 ${srcQ?.regionName || ''}${tm.bracketType.includes('losers') ? ' 敗者復活' : ''} - ${roundName}`;
    }
  } else {
    const isTdQualifier = tm.type === 'qualifier';
    oppDef = isTdQualifier
      ? td?.qualifiers?.[tm.regionId]?.teamDefsMap?.[oppName]
      : td?.mainTournament?.teamDefsMap?.[oppName];
    bracket = isTdQualifier
      ? (tm.bracketType === 'losers' ? td?.qualifiers?.[tm.regionId]?.losersBracket : td?.qualifiers?.[tm.regionId]?.mainBracket)
      : td?.mainTournament?.bracket;
    modalTitle = '都市対抗野球大会';
    const roundName = bracket ? getRoundName(bracket, tm.roundIdx) : '';
    modalSubtitle = isTdQualifier ? `地区予選 ${td?.qualifiers?.[tm.regionId]?.regionName}${tm.bracketType === 'losers' ? ' 敗者復活' : ''} - ${roundName}` : `本戦 - ${roundName}`;
  }

  const titleColor = (isUcType || isMjType) ? 'text-blue-400' : isRtType ? 'text-green-400' : isCsType ? 'text-purple-400' : isNsType ? 'text-red-400' : 'text-yellow-400';

  const handleTournamentChoice = (choice, opts = {}) => {
    setShowTournamentMatchModal(null);
    if (choice === 'manage') {
      startTournamentMatch(oppName, oppDef, {
        regionId: tm.regionId || null,
        roundIdx: tm.roundIdx,
        matchIdx: tm.matchIdx,
        bracketType: tm.bracketType,
      }, opts);
    } else {
      if (isUcType || isMjType) {
        const dataKey = isUcType ? 'universityChampionship' : 'meijiJingu';
        const srcData = { ...seasonData[dataKey] };
        if (srcData.bracket && srcData.teamDefsMap) {
          const def1 = srcData.teamDefsMap[tm.match.team1];
          const def2 = srcData.teamDefsMap[tm.match.team2];
          if (def1 && def2) {
            const result = simulateQuickMatch(def1, def2);
            recordTournamentResult(srcData.bracket, tm.roundIdx, tm.matchIdx, result.winner, result.score);
          }
        }
        setSeasonData(prev => ({ ...prev, [dataKey]: srcData }));
      } else if (isRtType) {
        const rtData = { ...seasonData.regionalTournament };
        const region = rtData.brackets?.[tm.regionId];
        if (region) {
          const def1 = region.teamDefsMap[tm.match.team1];
          const def2 = region.teamDefsMap[tm.match.team2];
          if (def1 && def2) {
            const result = simulateQuickMatch(def1, def2);
            recordTournamentResult(region.bracket, tm.roundIdx, tm.matchIdx, result.winner, result.score);
          }
        }
        setSeasonData(prev => ({ ...prev, regionalTournament: rtData }));
      } else if (isNsType || isCsType) {
        const dataKey = isCsType ? 'clubSenshuken' : 'nihonSenshuken';
        const srcData = { ...seasonData[dataKey] };
        const mainBt = isCsType ? 'club_senshuken' : 'nihon_senshuken';
        let targetBracket, teamDefsMap;
        if (tm.bracketType === mainBt) {
          targetBracket = srcData.mainTournament?.bracket;
          teamDefsMap = srcData.mainTournament?.teamDefsMap;
        } else if (tm.bracketType.includes('losers')) {
          targetBracket = srcData.qualifiers?.[tm.regionId]?.losersBracket;
          teamDefsMap = srcData.qualifiers?.[tm.regionId]?.teamDefsMap;
        } else {
          targetBracket = srcData.qualifiers?.[tm.regionId]?.mainBracket;
          teamDefsMap = srcData.qualifiers?.[tm.regionId]?.teamDefsMap;
        }
        if (targetBracket && teamDefsMap) {
          const def1 = teamDefsMap[tm.match.team1];
          const def2 = teamDefsMap[tm.match.team2];
          if (def1 && def2) {
            const result = simulateQuickMatch(def1, def2);
            recordTournamentResult(targetBracket, tm.roundIdx, tm.matchIdx, result.winner, result.score);
          }
        }
        setSeasonData(prev => ({ ...prev, [dataKey]: srcData }));
      } else {
        const td = { ...seasonData.toshitaikou };
        if (tm.type === 'qualifier' && tm.regionId) {
          const q = td.qualifiers[tm.regionId];
          if (q) {
            const targetBracket = tm.bracketType === 'losers' ? q.losersBracket : q.mainBracket;
            const def1 = q.teamDefsMap[tm.match.team1];
            const def2 = q.teamDefsMap[tm.match.team2];
            if (targetBracket && def1 && def2) {
              const result = simulateQuickMatch(def1, def2);
              recordTournamentResult(targetBracket, tm.roundIdx, tm.matchIdx, result.winner, result.score);
            }
          }
        } else if (tm.type === 'main' && td.mainTournament) {
          const mt = td.mainTournament;
          const def1 = mt.teamDefsMap[tm.match.team1];
          const def2 = mt.teamDefsMap[tm.match.team2];
          if (def1 && def2) {
            const result = simulateQuickMatch(def1, def2);
            recordTournamentResult(mt.bracket, tm.roundIdx, tm.matchIdx, result.winner, result.score);
          }
        }
        setSeasonData(prev => ({ ...prev, toshitaikou: td }));
      }
      executeSkipDay(1);
    }
  };

  return <PreGameModal
    seasonData={seasonData}
    userTeamName={userTeamName}
    formatDate={formatDate}
    getStartingPitcher={getStartingPitcher}
    handleGameChoice={handleTournamentChoice}
    setShowGameChoiceModal={() => setShowTournamentMatchModal(null)}
    tournamentInfo={{
      opponentName: oppName,
      title: modalTitle,
      subtitle: modalSubtitle,
      titleColor,
    }}
  />;
};

export default TournamentMatchModal;
