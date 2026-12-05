// 今日の自チームの大会の試合（「本日の対戦」欄に出すカード）。
// DateProgressScreen.jsx から切り出した。呼ぶ側が useMemo で包む。読むだけ。
// カードを押すとこの形のまま大会の小窓（TournamentMatchModal.jsx）に渡すので、
// type・bracketType・match は日を進めたときに小窓を開く getUser*MatchOnDate と同じ値にそろえる
// （都市対抗は type が 'qualifier'／'main'）。
import { getRoundName, getUserNextMatch } from '../../corporate/toshitaikou.js';

// 今日のトーナメント試合を取得（「本日の対戦」欄に表示するため）
export function findTodaysTournamentMatches(seasonData, userTeamName) {
  const matches = [];
  const cd = seasonData.currentDate;
  const isDateMatch = (d) => d && cd.year === d.year && cd.month === d.month && cd.day === d.day;

  // 都市対抗 予選
  const td = seasonData.toshitaikou;
  if (td?.generated && !td.qualifiersDone) {
    const qualifiers = td.qualifiers || {};
    for (const [regionId, q] of Object.entries(qualifiers)) {
      for (const [bracketType, bracket] of [['main', q.mainBracket], ['losers', q.losersBracket]]) {
        if (!bracket) continue;
        const um = getUserNextMatch(bracket, userTeamName);
        if (!um) continue;
        const matchDate = bracket.matchDates?.[um.roundIdx]?.[um.matchIdx] || bracket.roundDates?.[um.roundIdx];
        if (!isDateMatch(matchDate)) continue;
        const oppName = um.match.team1 === userTeamName ? um.match.team2 : um.match.team1;
        const oppDef = q.teamDefsMap[oppName];
        matches.push({
          type: 'qualifier', match: um.match,
          label: `都市対抗 地区予選 ${bracketType === 'losers' ? '敗者復活 ' : ''}${getRoundName(bracket, um.roundIdx)}`,
          opponent: oppName, oppDef, color: 'yellow',
          regionId, roundIdx: um.roundIdx, matchIdx: um.matchIdx, bracketType,
        });
      }
    }
  }
  // 都市対抗 本戦
  if (td?.mainTournament) {
    const mt = td.mainTournament;
    const bracket = mt.bracket;
    const um = td.phase !== 'done' ? getUserNextMatch(bracket, userTeamName) : null;
    if (um) {
      const matchDate = bracket?.matchDates?.[um.roundIdx]?.[um.matchIdx] || bracket?.roundDates?.[um.roundIdx];
      if (isDateMatch(matchDate)) {
        const oppName = um.match.team1 === userTeamName ? um.match.team2 : um.match.team1;
        const oppDef = mt.teamDefsMap[oppName];
        matches.push({
          type: 'main', match: um.match,
          label: `都市対抗 本戦 ${getRoundName(bracket, um.roundIdx)}`,
          opponent: oppName, oppDef, color: 'yellow',
          roundIdx: um.roundIdx, matchIdx: um.matchIdx, bracketType: 'main_tournament',
        });
      }
    }
  }
  // 地域トーナメント
  const rt = seasonData.regionalTournament;
  if (rt?.generated && rt.phase !== 'done' && rt.userRegionId) {
    const region = rt.brackets[rt.userRegionId];
    if (region && region.phase !== 'done') {
      const um = getUserNextMatch(region.bracket, userTeamName);
      if (um) {
        const matchDate = region.bracket.matchDates?.[um.roundIdx]?.[um.matchIdx] || region.bracket.roundDates?.[um.roundIdx];
        if (isDateMatch(matchDate)) {
          const oppName = um.match.team1 === userTeamName ? um.match.team2 : um.match.team1;
          const oppDef = region.teamDefsMap[oppName];
          matches.push({
            type: 'regional_tournament', match: um.match,
            label: `地域トーナメント ${region.regionName} ${getRoundName(region.bracket, um.roundIdx)}`,
            opponent: oppName, oppDef, color: 'green',
            regionId: rt.userRegionId, roundIdx: um.roundIdx, matchIdx: um.matchIdx, bracketType: 'regional_tournament',
          });
        }
      }
    }
  }
  // 日本選手権（予選＋本戦）
  const ns = seasonData.nihonSenshuken;
  if (ns?.generated && ns.phase !== 'done') {
    // 予選フェーズ
    if ((ns.phase === 'qualifiers' || ns.phase === 'qualifiers_done') && ns.qualifiers && ns.userRegionId) {
      const q = ns.qualifiers[ns.userRegionId];
      if (q && q.phase !== 'done') {
        for (const [bracketType, bracket] of [['nihon_senshuken_qualifier', q.mainBracket], ['nihon_senshuken_qualifier_losers', q.losersBracket]]) {
          if (!bracket) continue;
          const um = getUserNextMatch(bracket, userTeamName);
          if (!um) continue;
          const matchDate = bracket.matchDates?.[um.roundIdx]?.[um.matchIdx] || bracket.roundDates?.[um.roundIdx];
          if (!isDateMatch(matchDate)) continue;
          const oppName = um.match.team1 === userTeamName ? um.match.team2 : um.match.team1;
          const oppDef = q.teamDefsMap[oppName];
          matches.push({
            type: 'nihon_senshuken_qualifier', match: um.match,
            label: `日本選手権 地区予選 ${bracketType.includes('losers') ? '敗者復活 ' : ''}${getRoundName(bracket, um.roundIdx)}`,
            opponent: oppName, oppDef, color: 'red',
            regionId: ns.userRegionId, roundIdx: um.roundIdx, matchIdx: um.matchIdx, bracketType,
          });
        }
      }
    }
    // 本戦フェーズ
    if (ns.phase === 'main' && ns.mainTournament) {
      const nsBracket = ns.mainTournament.bracket;
      const um = ns.mainTournament.phase !== 'done' ? getUserNextMatch(nsBracket, userTeamName) : null;
      if (um) {
        const matchDate = nsBracket?.matchDates?.[um.roundIdx]?.[um.matchIdx] || nsBracket?.roundDates?.[um.roundIdx];
        if (isDateMatch(matchDate)) {
          const oppName = um.match.team1 === userTeamName ? um.match.team2 : um.match.team1;
          const oppDef = ns.mainTournament.teamDefsMap[oppName];
          matches.push({
            type: 'nihon_senshuken', match: um.match,
            label: `日本選手権 本戦 ${getRoundName(nsBracket, um.roundIdx)}`,
            opponent: oppName, oppDef, color: 'red',
            roundIdx: um.roundIdx, matchIdx: um.matchIdx, bracketType: 'nihon_senshuken',
          });
        }
      }
    }
  }
  // クラブ選手権（予選＋本戦）
  const csd = seasonData.clubSenshuken;
  if (csd?.generated && csd.phase !== 'done') {
    if ((csd.phase === 'qualifiers' || csd.phase === 'qualifiers_done') && csd.qualifiers && csd.userRegionId) {
      const q = csd.qualifiers[csd.userRegionId];
      if (q && q.phase !== 'done') {
        for (const [bracketType, bracket] of [['club_senshuken_qualifier', q.mainBracket], ['club_senshuken_qualifier_losers', q.losersBracket]]) {
          if (!bracket) continue;
          const um = getUserNextMatch(bracket, userTeamName);
          if (!um) continue;
          const matchDate = bracket.matchDates?.[um.roundIdx]?.[um.matchIdx] || bracket.roundDates?.[um.roundIdx];
          if (!isDateMatch(matchDate)) continue;
          const oppName = um.match.team1 === userTeamName ? um.match.team2 : um.match.team1;
          const oppDef = q.teamDefsMap[oppName];
          matches.push({
            type: 'club_senshuken_qualifier', match: um.match,
            label: `クラブ選手権 地区予選 ${bracketType.includes('losers') ? '敗者復活 ' : ''}${getRoundName(bracket, um.roundIdx)}`,
            opponent: oppName, oppDef, color: 'purple',
            regionId: csd.userRegionId, roundIdx: um.roundIdx, matchIdx: um.matchIdx, bracketType,
          });
        }
      }
    }
    if (csd.phase === 'main' && csd.mainTournament) {
      const csBracket = csd.mainTournament.bracket;
      const um = csd.mainTournament.phase !== 'done' ? getUserNextMatch(csBracket, userTeamName) : null;
      if (um) {
        const matchDate = csBracket?.matchDates?.[um.roundIdx]?.[um.matchIdx] || csBracket?.roundDates?.[um.roundIdx];
        if (isDateMatch(matchDate)) {
          const oppName = um.match.team1 === userTeamName ? um.match.team2 : um.match.team1;
          const oppDef = csd.mainTournament.teamDefsMap[oppName];
          matches.push({
            type: 'club_senshuken', match: um.match,
            label: `クラブ選手権 本戦 ${getRoundName(csBracket, um.roundIdx)}`,
            opponent: oppName, oppDef, color: 'purple',
            roundIdx: um.roundIdx, matchIdx: um.matchIdx, bracketType: 'club_senshuken',
          });
        }
      }
    }
  }
  return matches;
}
