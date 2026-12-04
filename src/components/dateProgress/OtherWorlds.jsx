// 日程画面の右列: 独立リーグ・大学リーグ・社会人の大会（背景の世界）。自分のモードのものだけ開き、
// ほかは「ほかの球界」に畳む。DateProgressScreen.jsx から切り出した。
import React from 'react';
import Collapse from './Collapse.jsx';
import { renderBracketWithLines as renderBracketWithLinesImpl } from './bracketRenderer.jsx';
import { getAllParallelLeagues, getAllUniversityLeagues } from '../../corporate/parallelWorldManager.js';
import { WORLD_DATA } from '../../corporate/worldData.js';
import { getLeagueRankFromTeams } from '../../corporate/corporateInit.js';
import { INDEPENDENT_LEAGUES } from '../../corporate/independentLeagueData.js';

// リーグの格（S〜D）を示す小バッジ。所属チームの現ランク最頻値で、
// トライアウト受験者の質もこの値でスケールされる。
const LEAGUE_RANK_STYLE = {
  S: 'bg-yellow-900/50 text-yellow-300 border-yellow-600/50',
  A: 'bg-orange-900/50 text-orange-300 border-orange-600/50',
  B: 'bg-green-900/50 text-green-300 border-green-600/50',
  C: 'bg-blue-900/50 text-blue-300 border-blue-600/50',
  D: 'bg-gray-700/60 text-gray-200 border-gray-500/50',
};
const LeagueRankBadge = ({ rank, className = '' }) => {
  if (!rank) return null;
  return (
    <span
      className={`px-1.5 py-0.5 rounded border text-xs font-bold leading-none ${LEAGUE_RANK_STYLE[rank] || LEAGUE_RANK_STYLE.D} ${className}`}
      title="リーグの格（所属チームのランクから算出。トライアウト受験者の質に影響）"
    >
      {rank}
    </span>
  );
};

// 右列の「ほかの球界」の見出しに並べる名前
const OTHER_WORLD_LABEL = { ind: '独立リーグ', uni: '大学リーグ', corp: '社会人の大会' };

// ⚠ 3つの欄はどれも部品（コンポーネント）にせず、描画の中で呼ぶ関数にしてある。
//    中身が無いとき（null）を見て「ほかの球界」に入れるかを決めるのと、大学リーグの欄が描画の中で
//    WORLD_DATA に自リーグの順位を書き写す順番（独立 → 大学 → 社会人）を変えないため。

// 平行世界リーグ順位表
const renderIndependentLeagues = ({ seasonData, showOtherLeagues, setShowOtherLeagues }) => {
  const parallelLeagues = getAllParallelLeagues();
  if (parallelLeagues.length === 0 && !seasonData.grandChampionship?.done) return null;
  return (
    <div className="bg-gradient-to-b from-gray-800 to-gray-900 rounded-2xl p-3 shadow-xl border border-emerald-700/30 mt-3">
      <h2
        className="text-sm font-bold text-emerald-400 mb-2 flex items-center gap-1.5 cursor-pointer select-none flex-wrap"
        onClick={() => setShowOtherLeagues(prev => !prev)}
      >
        <span>🌐</span> 独立リーグ状況
        {/* 自リーグ（並行世界リストには含まれないためヘッダーに表示） */}
        {(() => {
          const myTeams = seasonData?.settings?.teamNames || [];
          if (myTeams.length === 0) return null;
          const myRank = getLeagueRankFromTeams(myTeams);
          const myLeagueName = INDEPENDENT_LEAGUES[seasonData?.settings?.preset]?.name
            || seasonData?.settings?.leagueName || '所属リーグ';
          return (
            <span className="flex items-center gap-1 ml-1 font-normal">
              <span className="text-xs text-gray-300">所属:</span>
              <span className="text-xs text-gray-200 font-bold">{myLeagueName}</span>
              <LeagueRankBadge rank={myRank} />
            </span>
          );
        })()}
        <span className="text-xs text-gray-400 ml-auto">{showOtherLeagues ? '▲' : '▼'}</span>
      </h2>
      <Collapse open={showOtherLeagues}><div className="space-y-2">
        {parallelLeagues.map(league => {
          const leagueDef = INDEPENDENT_LEAGUES[league.id];
          const isTwoLeague = leagueDef?.leagueFormat === 'two';
          const leagueNames = leagueDef?.leagueNames;
          const halfCount = isTwoLeague ? Math.floor(league.standings.length / 2) : 0;
          return (
          <div key={league.id} className="bg-gray-800/50 rounded-lg p-2 border border-gray-700/30">
            <div className="text-xs font-bold text-gray-300 mb-1 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 min-w-0">
                <span className="truncate">{leagueDef?.name || league.name}</span>
                <LeagueRankBadge rank={getLeagueRankFromTeams(league.teams)} />
              </span>
              <span className="text-xs text-gray-300 flex-shrink-0">{leagueDef?.gamesPerSeason || '?'}試合中{Math.round(league.gamesPlayed)}試合消化</span>
            </div>
            {isTwoLeague && halfCount > 0 ? (
              <div className="space-y-1.5">
                {[0, 1].map(li => {
                  const lName = leagueNames?.[li] || `リーグ${li + 1}`;
                  const lTeams = league.standings.filter((_, idx) => {
                    const teamIdx = league.teams.indexOf(league.standings[idx]?.team);
                    return teamIdx >= 0 && Math.floor(teamIdx / halfCount) === li;
                  }).sort((a, b) => b.winRate - a.winRate || b.wins - a.wins);
                  return (
                    <div key={li}>
                      <div className="text-xs text-gray-400 font-bold mb-0.5">{lName}</div>
                      <div className="space-y-0.5">
                        {lTeams.map((s, i) => {
                          const wr = (s.wins + s.losses) > 0 ? (s.wins / (s.wins + s.losses)).toFixed(3) : '.000';
                          return (
                            <div key={s.team} className="flex items-center text-xs gap-1">
                              <span className={`w-4 text-center font-bold ${i === 0 ? 'text-yellow-400' : 'text-gray-400'}`}>{i + 1}</span>
                              <span className="flex-1 text-gray-200 truncate">{s.team}</span>
                              <span className="text-green-400 w-5 text-right">{s.wins}</span>
                              <span className="text-gray-400">-</span>
                              <span className="text-red-400 w-5">{s.losses}</span>
                              <span className="text-gray-300 w-8 text-right font-mono">{wr}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
            <div className="space-y-0.5">
              {league.standings.map((s, i) => {
                const wr = (s.wins + s.losses) > 0 ? (s.wins / (s.wins + s.losses)).toFixed(3) : '.000';
                return (
                  <div key={s.team} className="flex items-center text-xs gap-1">
                    <span className={`w-4 text-center font-bold ${i === 0 ? 'text-yellow-400' : 'text-gray-400'}`}>{i + 1}</span>
                    <span className="flex-1 text-gray-200 truncate">{s.team}</span>
                    <span className="text-green-400 w-5 text-right">{s.wins}</span>
                    <span className="text-gray-400">-</span>
                    <span className="text-red-400 w-5">{s.losses}</span>
                    <span className="text-gray-300 w-8 text-right font-mono">{wr}</span>
                  </div>
                );
              })}
            </div>
            )}
          </div>
          );
        })}
        {seasonData.grandChampionship?.done && (() => {
          const gc = seasonData.grandChampionship;
          const champLeagueMap = {};
          for (const c of gc.champions || []) {
            champLeagueMap[c.team] = c.leagueName || c.league;
          }
          const roundLabels = { 1: '決勝', 2: '準決勝', 3: '準々決勝', 4: '1回戦' };
          const numRounds = gc.bracket.rounds.length;
          return (
            <div className="bg-orange-900/20 rounded-lg p-2 border border-orange-700/30">
              <div className="text-xs font-bold text-orange-400 mb-1">🏆 独立リーググランドチャンピオンシップ</div>
              <div className="text-xs text-gray-300 mb-1">
                <span className="text-orange-300 font-bold">優勝: {gc.bracket.champion}</span>
                {gc.bracket.runnerUp && <span className="text-gray-400 ml-2">準優勝: {gc.bracket.runnerUp}</span>}
              </div>
              <div className="text-xs text-gray-300 mb-1 flex flex-wrap gap-x-2">
                {gc.champions.map((c, ci) => (
                  <span key={ci}><span className="text-gray-400">{champLeagueMap[c.team]}:</span> {c.team}</span>
                ))}
              </div>
              <div className="space-y-1">
                {gc.bracket.rounds.map((round, ri) => {
                  const realMatches = round.filter(m => !m.isBye);
                  if (realMatches.length === 0) return null;
                  const label = roundLabels[numRounds - ri] || `${ri + 1}回戦`;
                  return (
                    <div key={ri}>
                      <div className="text-xs text-orange-600 font-bold">{label}</div>
                      {realMatches.map((m, mi) => (
                        <div key={mi} className="flex items-center text-xs gap-1">
                          <span className={`flex-1 truncate ${m.winner === m.team1 ? 'text-orange-300 font-bold' : 'text-gray-400'}`}>{m.team1}</span>
                          <span className="text-gray-400 font-mono">{m.score || ''}</span>
                          <span className={`flex-1 truncate text-right ${m.winner === m.team2 ? 'text-orange-300 font-bold' : 'text-gray-400'}`}>{m.team2}</span>
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}
      </div></Collapse>
    </div>
  );
};

// 大学リーグ順位表
const renderUniversityLeagues = ({ seasonData, isUniversity, showUniversityLeagues, setShowUniversityLeagues, expandedUniLeagues, setExpandedUniLeagues }) => {
  // 大学モード: ユーザーリーグの順位をWORLD_DATAに同期（simulateUniversityLeagueDateはユーザーリーグをスキップするため）
  // springStandings != null = recordGameResultが秋季初試合でリセット済み → 実際に秋季が始まっている
  if (isUniversity && seasonData.standings?.length > 0) {
    const uniInfo = WORLD_DATA.universityLeague;
    const userRegionId = uniInfo?.userRegion;
    const userDiv = uniInfo?.userDivision || 1;
    const hasDivisions = (uniInfo?.numDivisions || 1) >= 2;
    const league = WORLD_DATA.universityLeagues?.[userRegionId];
    if (league) {
      const isAutumnStarted = seasonData.springStandings != null;
      const seasonKey = isAutumnStarted ? 'fall' : 'spring';
      const seasonObj = league[seasonKey];
      if (seasonObj) {
        const rows = seasonData.standings.map(s => ({
          team: s.team, wins: s.wins || 0, losses: s.losses || 0,
          draws: s.draws || 0, winRate: s.winRate || 0, gamesPlayed: s.gamesPlayed || 0,
        }));
        if (hasDivisions) {
          seasonObj[`standings${userDiv}`] = rows;
        } else {
          seasonObj.standings = rows;
        }
        seasonObj.done = seasonData.phase === 'off_season';
        if (isAutumnStarted) {
          if (league.spring) league.spring.done = true;
          seasonObj._active = true;
        }
      }
    }
  }
  const uniLeagues = getAllUniversityLeagues();
  if (uniLeagues.length === 0) return null;
  const activeLeagues = uniLeagues.filter(l => l.playedGames > 0 || l.currentSeason !== '終了');
  if (activeLeagues.length === 0 && !uniLeagues.some(l => l.springDone || l.fallDone)) return null;
  return (
    <div className="bg-gradient-to-b from-gray-800 to-gray-900 rounded-2xl p-3 shadow-xl border border-blue-700/30 mt-3">
      <h2
        className="text-sm font-bold text-blue-400 mb-2 flex items-center gap-1.5 cursor-pointer select-none"
        onClick={() => setShowUniversityLeagues(prev => !prev)}
      >
        大学リーグ
        <span className="text-xs text-gray-400 ml-1">({uniLeagues.length}リーグ)</span>
        <span className="text-xs text-gray-400 ml-auto">{showUniversityLeagues ? '▲' : '▼'}</span>
      </h2>
      <Collapse open={showUniversityLeagues}><div className="space-y-1">
        {uniLeagues.map(league => {
          const isExpanded = expandedUniLeagues[league.id] || false;
          const toggleLeague = () => setExpandedUniLeagues(prev => ({ ...prev, [league.id]: !prev[league.id] }));
          const renderStandingsRow = (s, i) => {
            const wr = (s.wins + s.losses) > 0 ? (s.wins / (s.wins + s.losses)).toFixed(3) : '.000';
            return (
              <div key={s.team} className="flex items-center text-xs gap-1">
                <span className={`w-4 text-center font-bold ${i === 0 ? 'text-yellow-400' : 'text-gray-400'}`}>{i + 1}</span>
                <span className="flex-1 text-gray-200 truncate">{s.team}</span>
                <span className="text-green-400 w-5 text-right">{s.wins}</span>
                <span className="text-gray-400">-</span>
                <span className="text-red-400 w-5">{s.losses}</span>
                <span className="text-gray-300 w-8 text-right font-mono">{wr}</span>
              </div>
            );
          };
          return (
            <div key={league.id} className="bg-gray-800/50 rounded-lg px-2 py-1.5 border border-gray-700/30">
              <div
                className="text-xs font-bold text-gray-300 flex items-center justify-between cursor-pointer select-none"
                onClick={toggleLeague}
              >
                <span>{league.name}</span>
                <span className="flex items-center gap-2">
                  <span className="text-xs text-blue-400/70">{league.currentSeason}</span>
                  <span className="text-xs text-gray-400">{league.playedGames}/{league.totalGames}</span>
                  <span className="text-xs text-gray-400">{isExpanded ? '▲' : '▼'}</span>
                </span>
              </div>
              <Collapse open={isExpanded}><div className="mt-1 space-y-0.5">
                {league.divisions ? (
                  <div className="space-y-1.5">
                    {Array.from({ length: league.numDivisions || 2 }, (_, d) => {
                      const divKey = `div${d + 1}`;
                      const divLabel = `${d + 1}部`;
                      const divColor = d === 0 ? 'text-blue-400/60' : 'text-gray-400';
                      return (
                        <div key={divKey}>
                          <div className={`text-xs ${divColor} font-bold mb-0.5`}>{divLabel}</div>
                          <div className="space-y-0.5">
                            {(league.standings[divKey] || []).map((s, i) => renderStandingsRow(s, i))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="space-y-0.5">
                    {(Array.isArray(league.standings) ? league.standings : []).map((s, i) => renderStandingsRow(s, i))}
                  </div>
                )}
              </div></Collapse>
            </div>
          );
        })}
      </div></Collapse>
    </div>
  );
};

// 社会人トーナメント（全非社会人モード: 折りたたみ式・トーナメント表付き）
const renderCorporateTournaments = ({ renderBracketWithLines, uniRtRegionTab, setUniRtRegionTab, showCorporateTournaments, setShowCorporateTournaments, expandedCorpTournaments, setExpandedCorpTournaments }) => {
  const corpToshi = WORLD_DATA.corporateToshitaikou;
  const corpNS = WORLD_DATA.corporateNihonSenshuken;
  const corpCS = WORLD_DATA.corporateClubSenshuken;
  const corpRT = WORLD_DATA.corporateRegionalTournament;
  if (!corpToshi?.generated && !corpNS?.generated && !corpCS?.generated && !corpRT?.generated) return null;

  const thColors = { yellow: 'text-yellow-400', red: 'text-red-400', green: 'text-green-400', purple: 'text-purple-400' };
  const bgColors = { yellow: 'bg-yellow-900/20 border-yellow-700/30', red: 'bg-red-900/20 border-red-700/30', green: 'bg-green-900/20 border-green-700/30', purple: 'bg-purple-900/20 border-purple-700/30' };

  // トーナメント表レンダラー（大学モード向け・観戦のみ）
  const renderUniCorpBracket = (key, data) => {
    if (key === 'rt') {
      const brackets = data.brackets || {};
      const regionIds = Object.keys(brackets);
      if (regionIds.length === 0) return null;
      const activeId = (uniRtRegionTab && brackets[uniRtRegionTab]) ? uniRtRegionTab : regionIds[0];
      const active = brackets[activeId];
      return (
        <div>
          <div className="flex flex-wrap gap-1 mb-2">
            {regionIds.map(rid => {
              const r = brackets[rid];
              return (
                <button key={rid} onClick={() => setUniRtRegionTab(rid)}
                  className={`px-1.5 py-0.5 rounded text-xs font-bold transition ${rid === activeId ? 'seg-on' : r.champion ? 'seg opacity-60' : 'seg'}`}>
                  {r.regionName}{r.champion ? '✓' : ''}
                </button>
              );
            })}
          </div>
          {active?.bracket
            ? renderBracketWithLines(active.bracket, active.teamDefsMap)
            : <div className="text-xs text-gray-400 text-center py-2">ブラケット未生成</div>
          }
        </div>
      );
    }
    if (key === 'toshi') {
      const mt = data.mainTournament;
      if (mt?.bracket) {
        return (
          <div>
            {data.mainDone && data.champion && <div className="text-xs text-yellow-300 font-bold text-center mb-1">🏆 優勝: {data.champion}{data.runnerUp ? ` / 準優勝: ${data.runnerUp}` : ''}</div>}
            {renderBracketWithLines(mt.bracket, mt.teamDefsMap)}
          </div>
        );
      }
      // 本戦未開始 → 最初の予選を表示
      const qualifiers = data.qualifiers || {};
      const firstQId = Object.keys(qualifiers)[0];
      const firstQ = qualifiers[firstQId];
      if (firstQ?.mainBracket) {
        return (
          <div>
            <div className="text-xs text-gray-300 mb-1">{firstQ.regionName} 地区予選（他地域省略）</div>
            {renderBracketWithLines(firstQ.mainBracket, firstQ.teamDefsMap)}
          </div>
        );
      }
      return <div className="text-xs text-gray-400 text-center py-2">予選進行中</div>;
    }
    if (key === 'ns' || key === 'cs') {
      const mt = data.mainTournament;
      const color = key === 'ns' ? 'text-red-300' : 'text-purple-300';
      if (mt?.bracket) {
        return (
          <div>
            {data.done && data.champion && <div className={`text-xs ${color} font-bold text-center mb-1`}>🏆 優勝: {data.champion}{data.runnerUp ? ` / 準優勝: ${data.runnerUp}` : ''}</div>}
            {renderBracketWithLines(mt.bracket, mt.teamDefsMap)}
          </div>
        );
      }
      return <div className="text-xs text-gray-400 text-center py-2">予選進行中（本戦ブラケット未生成）</div>;
    }
    return null;
  };

  const tournamentList = [];
  if (corpRT?.generated) {
    const champions = [];
    for (const rid of Object.keys(corpRT.brackets || {})) {
      const r = corpRT.brackets[rid];
      if (r?.champion) champions.push({ region: r.regionName, team: r.champion });
    }
    const inProgressCount = Object.keys(corpRT.brackets || {}).length - champions.length;
    const status = inProgressCount > 0 ? `${inProgressCount}地域 進行中` : null;
    tournamentList.push({ key: 'rt', label: '地域トーナメント', color: 'green', champions, status, data: corpRT });
  }
  if (corpToshi?.generated) {
    const status = corpToshi.mainDone ? null : !corpToshi.qualifiersDone ? '予選中' : corpToshi.mainTournament ? '本戦中' : '本戦 準備中';
    tournamentList.push({ key: 'toshi', label: '都市対抗', color: 'yellow', champion: corpToshi.mainDone ? corpToshi.champion : null, runnerUp: corpToshi.mainDone ? corpToshi.runnerUp : null, status, data: corpToshi });
  }
  if (corpNS?.generated) {
    const status = corpNS.done ? null : corpNS.phase === 'main' ? '本戦中' : '予選中';
    tournamentList.push({ key: 'ns', label: '日本選手権', color: 'red', champion: corpNS.done ? corpNS.champion : null, runnerUp: corpNS.done ? corpNS.runnerUp : null, status, data: corpNS });
  }
  if (corpCS?.generated) {
    const status = corpCS.done ? null : corpCS.phase === 'main' ? '本戦中' : '予選中';
    tournamentList.push({ key: 'cs', label: 'クラブ選手権', color: 'purple', champion: corpCS.done ? corpCS.champion : null, runnerUp: corpCS.done ? corpCS.runnerUp : null, status, data: corpCS });
  }
  if (tournamentList.length === 0) return null;

  return (
    <div className="bg-gradient-to-b from-gray-800 to-gray-900 rounded-2xl p-3 shadow-xl border border-yellow-700/30 mt-3">
      <h2
        className="text-sm font-bold text-yellow-400 flex items-center gap-1.5 cursor-pointer select-none"
        onClick={() => setShowCorporateTournaments(prev => !prev)}
      >
        <span>🏢</span> 社会人トーナメント
        <span className="text-xs text-gray-400 ml-auto">{showCorporateTournaments ? '▲' : '▼'}</span>
      </h2>
      <Collapse open={showCorporateTournaments}><div className="space-y-1.5 mt-2">
        {tournamentList.map((t) => {
          const isExpanded = expandedCorpTournaments[t.key] || false;
          return (
            <div key={t.key} className={`rounded-lg border ${bgColors[t.color]}`}>
              {/* ヘッダー行（クリックでトーナメント表開閉） */}
              <div
                className="px-2 py-1.5 flex items-center gap-1 cursor-pointer select-none"
                onClick={() => setExpandedCorpTournaments(prev => ({ ...prev, [t.key]: !prev[t.key] }))}
              >
                <span className={`text-xs font-bold ${thColors[t.color]}`}>{t.champion || (t.champions?.length > 0 && !t.status) ? '🏆' : '⚾'} {t.label}</span>
                {t.status && <span className="text-xs text-gray-400 font-normal ml-1">{t.status}</span>}
                <span className="text-xs text-gray-400 ml-auto">{isExpanded ? '▲' : '▼'}</span>
              </div>
              {/* 結果サマリー */}
              <div className="px-2 pb-1.5">
                {t.champions ? (
                  <div className="flex flex-wrap gap-x-2">
                    {t.champions.map((c, ci) => (
                      <span key={ci} className="text-xs"><span className="text-gray-400">{c.region}:</span> <span className="text-gray-200">{c.team}</span></span>
                    ))}
                    {t.champions.length === 0 && <span className="text-xs text-gray-400">開催中...</span>}
                  </div>
                ) : t.champion ? (
                  <div className="text-xs text-gray-300">
                    <span className={`${thColors[t.color]} font-bold`}>優勝: {t.champion}</span>
                    {t.runnerUp && <span className="text-gray-400 ml-2">準優勝: {t.runnerUp}</span>}
                  </div>
                ) : (
                  <div className="text-xs text-gray-400">開催中...</div>
                )}
              </div>
              {/* トーナメント表（展開時） */}
              <Collapse open={isExpanded}>
                <div className="px-2 pb-2 border-t border-gray-700/40 pt-2">
                  {renderUniCorpBracket(t.key, t.data)}
                </div>
              </Collapse>
            </div>
          );
        })}
      </div></Collapse>
    </div>
  );
};


const OtherWorlds = ({ seasonData, userTeamName, modeCapabilities, isCorporate, isUniversity, showOtherLeagues, setShowOtherLeagues, showUniversityLeagues, setShowUniversityLeagues, expandedUniLeagues, setExpandedUniLeagues, showCorporateTournaments, setShowCorporateTournaments, expandedCorpTournaments, setExpandedCorpTournaments, uniRtRegionTab, setUniRtRegionTab, showOtherWorlds, setShowOtherWorlds }) => {
  // ブラケット描画は bracketRenderer.jsx（userTeamName を渡す薄いラッパー）
  const renderBracketWithLines = (bracket, teamDefsMap = null) =>
    renderBracketWithLinesImpl(bracket, teamDefsMap, userTeamName);

  // 平行世界リーグ順位表
  const indSection = WORLD_DATA.initialized && renderIndependentLeagues({ seasonData, showOtherLeagues, setShowOtherLeagues });

  // 大学リーグ順位表
  const uniLeagueSection = WORLD_DATA.initialized && renderUniversityLeagues({
    seasonData, isUniversity, showUniversityLeagues, setShowUniversityLeagues, expandedUniLeagues, setExpandedUniLeagues,
  });

  // 社会人トーナメント（全非社会人モード: 折りたたみ式・トーナメント表付き）
  const corpSection = !isCorporate && WORLD_DATA.initialized && renderCorporateTournaments({
    renderBracketWithLines, uniRtRegionTab, setUniRtRegionTab,
    showCorporateTournaments, setShowCorporateTournaments, expandedCorpTournaments, setExpandedCorpTournaments,
  });

  // ⚠ 自分のモードに関係しない球界（大学なら独立リーグ・社会人の大会）は「ほかの球界」に畳む。
  //    以前は大学で遊んでいても右列に「独立リーグ状況」「社会人トーナメント（開催中...）」が
  //    開いたまま並んでいた（UI点検 S10）。中身と開け閉めの state はそのまま使う
  const sections = [
    { key: 'ind', node: indSection, mine: modeCapabilities.independent },
    { key: 'uni', node: uniLeagueSection, mine: isUniversity },
    { key: 'corp', node: corpSection, mine: false },
  ];
  const mineNodes = sections.filter(x => x.mine && x.node);
  const otherNodes = sections.filter(x => !x.mine && x.node);
  return (
    <>
      {mineNodes.map(x => <React.Fragment key={x.key}>{x.node}</React.Fragment>)}
      {otherNodes.length > 0 && (
        <div className="bg-gradient-to-b from-gray-800 to-gray-900 rounded-2xl p-3 shadow-xl border border-gray-700/30 mt-3" data-testid="other-worlds">
          <h2 className="text-sm font-bold text-gray-200 flex items-center gap-1.5 cursor-pointer select-none"
            onClick={() => setShowOtherWorlds(v => !v)}>
            ほかの球界
            <span className="text-xs text-gray-400 font-normal">（{otherNodes.map(x => OTHER_WORLD_LABEL[x.key]).join('・')}）</span>
            <span className="text-xs text-gray-400 ml-auto">{showOtherWorlds ? '▲' : '▼'}</span>
          </h2>
          <Collapse open={showOtherWorlds}>
            <div className="-mt-1">
              {otherNodes.map(x => <React.Fragment key={x.key}>{x.node}</React.Fragment>)}
            </div>
          </Collapse>
        </div>
      )}
    </>
  );
};

export default OtherWorlds;
