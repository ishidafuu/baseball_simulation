// 日程画面の左列: 「本日の対戦」（自チームの大会の試合カードと、リーグ戦の試合カード）。
// DateProgressScreen.jsx から切り出した。
import { getTeamAbbreviation } from '../../teams-data.js';
import { SEASON_PHASES, formatDate } from '../../season/seasonManager.js';
import { formatEra } from '../../utils/pitchingRates.js';
import { getStartingPitcher, determinePitcherDecisions } from './gameInfo.js';

const TodaysGames = ({ seasonData, userTeamName, todaysGames, todaysTournamentMatches, isTwoLeague, league1Teams, league2Teams, setShowTournamentMatchModal }) => {
  return (
    <div className="bg-gradient-to-b from-gray-800 to-gray-900 rounded-2xl p-2 shadow-xl border border-gray-700/30">
      <h2 className="text-sm font-bold text-white mb-1.5 flex items-center gap-1.5">
        <span>{formatDate(seasonData.currentDate)} の対戦</span>
        <span className="text-xs font-normal text-gray-400 ml-1">{todaysGames.length + todaysTournamentMatches.length}試合</span>
      </h2>
      <div>
      {/* トーナメント試合カード */}
      {todaysTournamentMatches.map((tm, idx) => {
        const userStarter = getStartingPitcher(userTeamName);
        const oppStarter = getStartingPitcher(tm.opponent);
        const colorMap = {
          green: { bg: 'from-green-900/40 to-green-800/20', border: 'border-green-500/40', shadow: 'shadow-green-900/20', text: 'text-green-400' },
          red: { bg: 'from-red-900/40 to-red-800/20', border: 'border-red-500/40', shadow: 'shadow-red-900/20', text: 'text-red-400' },
          purple: { bg: 'from-purple-900/40 to-purple-800/20', border: 'border-purple-500/40', shadow: 'shadow-purple-900/20', text: 'text-purple-400' },
          yellow: { bg: 'from-yellow-900/40 to-yellow-800/20', border: 'border-yellow-500/40', shadow: 'shadow-yellow-900/20', text: 'text-yellow-400' },
        };
        const c = colorMap[tm.color] || colorMap.yellow;
        return (
        <div key={`tm-${idx}`}
          onClick={() => setShowTournamentMatchModal({ opponent: tm.opponent, oppDef: tm.oppDef, roundIdx: tm.roundIdx, matchIdx: tm.matchIdx, bracketType: tm.bracketType, regionId: tm.regionId })}
          className={`mb-1.5 rounded-lg p-2.5 border shadow-md cursor-pointer hover:brightness-125 transition bg-gradient-to-r ${c.bg} ${c.border} ${c.shadow}`}>
          <div className={`text-xs font-bold mb-1 ${c.text}`}>
            🏆 {tm.label}
          </div>
          <div className="flex items-center justify-center gap-4">
            <div className="text-center">
              <div className="text-white font-bold text-sm">{userTeamName}</div>
              {userStarter && <div className="text-xs text-gray-300">先発: {userStarter.name}</div>}
            </div>
            <span className="text-gray-400 text-xs font-bold">VS</span>
            <div className="text-center">
              <div className="text-white font-bold text-sm">{tm.opponent}</div>
              {oppStarter && <div className="text-xs text-gray-300">先発: {oppStarter.name}</div>}
            </div>
          </div>
        </div>
        );
      })}
      {todaysGames.length === 0 && todaysTournamentMatches.length === 0 ? (
        <div className="text-center py-3 bg-gray-800/50 rounded-xl h-full flex flex-col items-center justify-center">
          <div className="text-gray-400 text-xl mb-1">⚾</div>
          <span className="text-gray-400 text-xs">本日は試合がありません（休養日）</span>
        </div>
      ) : todaysGames.length > 0 ? (
        <div>
          {(() => {
            const renderGameCards = (games) => (
              <div className="grid grid-cols-2 gap-1">
                {games.map(game => {
            const awayPitcher = getStartingPitcher(game.away);
            const homePitcher = getStartingPitcher(game.home);
            const hasResult = !!game.result;
            const isUserGame = game.home === userTeamName || game.away === userTeamName;
            let todaySeriesInfo = null;
            if (game.seriesId && game.phase === SEASON_PHASES.PLAYOFFS) {
              const seriesAll = (seasonData.schedule || []).filter(g => g.seriesId === game.seriesId && !g.result?.cancelled);
              const played = seriesAll.filter(g => g.result);
              const homeTeamInSeries = seriesAll.find(g => g.seriesGame === 1)?.home || game.home;
              let hWins = 0, aWins = 0;
              played.forEach(g => {
                const hWon = g.result.homeScore > g.result.awayScore;
                const isSeriesHome = g.home === homeTeamInSeries;
                if ((hWon && isSeriesHome) || (!hWon && !isSeriesHome)) hWins++;
                else aWins++;
              });
              const roundLabel = game.playoffRound === 'semi' ? '準決勝' : '決勝';
              todaySeriesInfo = `${roundLabel} 第${game.seriesGame}戦 (${hWins}-${aWins})`;
            }
            return (
              <div key={game.id} className={`rounded-lg p-1.5 transition-all relative overflow-hidden ${
                isUserGame && !hasResult ? 'bg-gradient-to-br from-blue-900/50 to-blue-800/30 border border-blue-500/30 shadow-md shadow-blue-900/20' :
                hasResult ? 'bg-gray-800/60 border border-gray-700/20' :
                'bg-gradient-to-br from-gray-800 to-gray-800 border border-gray-700/20'
              }`}>
                {isUserGame && !hasResult && <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-blue-400 via-blue-500 to-blue-400"></div>}
                {todaySeriesInfo && (
                  <div className="text-center mb-1.5">
                    <span className="text-xs bg-yellow-600/30 text-yellow-300 font-bold px-2 py-0.5 rounded-full">{todaySeriesInfo}</span>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <div className="text-center flex-1">
                    <div className={`font-bold text-sm ${game.away === userTeamName ? 'text-yellow-300' : 'text-white'}`}>{getTeamAbbreviation(game.away)}</div>
                    <div className="text-xs text-gray-300 truncate">{awayPitcher ? awayPitcher.name : '先発未定'}</div>
                    {awayPitcher && !hasResult && (() => {
                      const ps = awayPitcher.seasonStats?.pitching;
                      if (!ps || !ps.games) return null;
                      const era = formatEra(ps);
                      const parts = [`${ps.wins || 0}勝${ps.losses || 0}敗`];
                      if ((ps.saves || 0) > 0) parts.push(`${ps.saves}S`);
                      if ((ps.holds || 0) > 0) parts.push(`${ps.holds}H`);
                      parts.push(`防${era}`);
                      return <div className="text-xs text-gray-300">{parts.join(' ')}</div>;
                    })()}
                  </div>
                  {hasResult ? (
                    <div className="px-3 text-center">
                      <div className="flex items-center gap-1.5">
                        <span className={`text-base font-black font-mono ${game.result.awayScore > game.result.homeScore ? 'text-green-400' : 'text-gray-300'}`}>{game.result.awayScore}</span>
                        <span className="text-gray-400 text-xs">-</span>
                        <span className={`text-base font-black font-mono ${game.result.homeScore > game.result.awayScore ? 'text-green-400' : 'text-gray-300'}`}>{game.result.homeScore}</span>
                      </div>
                      {/* 勝敗投手・セーブ表示 */}
                      {(() => {
                        const dec = game.result.decisions || determinePitcherDecisions(game.result);
                        const parts = [];
                        if (dec.winningPitcher) parts.push(<span key="w" className="text-green-400">○{dec.winningPitcher.name}</span>);
                        if (dec.losingPitcher) parts.push(<span key="l" className="text-red-400">●{dec.losingPitcher.name}</span>);
                        if (dec.savePitcher) parts.push(<span key="s" className="text-indigo-400">S{dec.savePitcher.name}</span>);
                        if (parts.length === 0) return <div className="text-xs text-gray-400 mt-0.5">試合終了</div>;
                        return <div className="text-xs mt-0.5 flex flex-wrap justify-center gap-x-1.5">{parts}</div>;
                      })()}
                      {/* 投手交代理由（ユーザーチームのみ） */}
                      {isUserGame && game.result.pitcherChanges?.length > 0 && (
                        <div className="mt-1 border-t border-gray-700/50 pt-1">
                          {game.result.pitcherChanges
                            .filter(c => c.team === userTeamName)
                            .slice(0, 3)
                            .map((c, ci) => (
                            <div key={ci} className="text-xs text-gray-300 leading-tight">
                              <span className="text-yellow-400">{c.inning}回</span> {c.out}→<span className="text-cyan-300">{c.in}</span>
                              <span className="text-gray-400 ml-0.5">({c.role})</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="px-3 text-center">
                      <div className="text-gray-400 text-xs font-bold tracking-wider">VS</div>
                    </div>
                  )}
                  <div className="text-center flex-1">
                    <div className={`font-bold text-sm ${game.home === userTeamName ? 'text-yellow-300' : 'text-white'}`}>{getTeamAbbreviation(game.home)}</div>
                    <div className="text-xs text-gray-300 truncate">{homePitcher ? homePitcher.name : '先発未定'}</div>
                    {homePitcher && !hasResult && (() => {
                      const ps = homePitcher.seasonStats?.pitching;
                      if (!ps || !ps.games) return null;
                      const era = formatEra(ps);
                      const parts = [`${ps.wins || 0}勝${ps.losses || 0}敗`];
                      if ((ps.saves || 0) > 0) parts.push(`${ps.saves}S`);
                      if ((ps.holds || 0) > 0) parts.push(`${ps.holds}H`);
                      parts.push(`防${era}`);
                      return <div className="text-xs text-gray-300">{parts.join(' ')}</div>;
                    })()}
                  </div>
                </div>
              </div>
            );
                })}
              </div>
            );
            if (isTwoLeague) {
              const l1Games = todaysGames.filter(g => league1Teams.includes(g.home) && league1Teams.includes(g.away));
              const l2Games = todaysGames.filter(g => league2Teams.includes(g.home) && league2Teams.includes(g.away));
              const interGames = todaysGames.filter(g => !l1Games.includes(g) && !l2Games.includes(g));
              return (
                <div className="space-y-1.5">
                  {l1Games.length > 0 && renderGameCards(l1Games)}
                  {l2Games.length > 0 && renderGameCards(l2Games)}
                  {interGames.length > 0 && renderGameCards(interGames)}
                </div>
              );
            }
            return renderGameCards(todaysGames);
          })()}
        </div>
      ) : null}
      </div>
    </div>
  );
};

export default TodaysGames;
