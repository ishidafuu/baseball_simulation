// 日程画面の左列: 月のカレンダー（見出しの日付・月間戦績・月送り・日送りのボタンと、日ごとのマス）。
// DateProgressScreen.jsx から切り出した。表示だけで、日を進める処理は呼ぶ側から受け取る。
import { getTeamAbbreviation } from '../../teams-data.js';
import { SEASON_PHASES } from '../../season/seasonManager.js';
import { KEY_HINT_CLASS } from '../useKeyAction.js';

// カレンダーのマスに出す行事名（`calendarCells` の eventLabel）の色
const getEventColor = (label) => {
  if (label === 'シーズン終了') return 'text-red-400';
  if (label === 'プレーオフ' || label === 'グランドCS') return 'text-yellow-400';
  if (label === '契約更改') return 'text-teal-400';
  if (label === '退団') return 'text-red-400';
  if (label === 'トライアウト') return 'text-orange-400';
  if (label === 'スカウト入団') return 'text-cyan-400';
  if (label === 'セレクション') return 'text-pink-400';
  if (label === 'オフシーズン') return 'text-gray-300';
  if (label === 'キャンプ') return 'text-green-400';
  if (label === 'ドラフト') return 'text-purple-400';
  return 'text-gray-400';
};

const CalendarCard = ({ seasonData, selectedMonth, setSelectedMonth, todayDow, dayNames, monthlyStats, calendarCells, calendarLabel, userTeamName, isTwoLeague, league1Teams, league2Teams, isSimulating, autoAdvanceLeft, daysToNextGame, startAutoAdvance, handleProgressDate }) => {
  return (
    <div className="bg-gradient-to-b from-gray-800 to-gray-900 rounded-2xl p-3 shadow-xl border border-gray-700/30 mb-3">
      <div className="flex items-center justify-between mb-2">
        <h2 className="text-lg font-bold text-white flex items-center gap-2">
          {/* 撤去した進行バーの日付をここへ統合してある。
              ⚠ **「4月」と日付を並べて出さないこと**。今月を見ている間ずっと
              同じ月が2回出る（実際にそうなっていた）。見出しは1つだけ持ち、
              今月なら日付・他の月なら月、と中身を入れ替える。
              ⚠ 枠も地色も持たせない。見出しの中の見出しになって、
              隣の月間戦績と格が揃わなかった */}
          {selectedMonth === seasonData.currentDate.month ? (
            <span className="tabular-nums whitespace-nowrap">
              <span className="text-gray-300 font-normal text-sm mr-1">{seasonData.currentDate.year}年</span>
              <span className="text-white">{seasonData.currentDate.month}月{seasonData.currentDate.day}日</span>
              <span className={`ml-0.5 text-sm ${todayDow === 0 ? 'text-red-400' : todayDow === 6 ? 'text-blue-400' : 'text-gray-300'}`}>
                ({dayNames[todayDow]})
              </span>
            </span>
          ) : (
            <span className="tabular-nums whitespace-nowrap">
              <span className="text-gray-300 font-normal text-sm mr-1">{seasonData.currentDate.year}年</span>
              <span className="text-white">{selectedMonth}月</span>
            </span>
          )}
          {/* ⚠ 見ている月の戦績。今月を見ている間は見出しが日付になるので、頭に「今月」を付ける
              （以前は無く、通算の成績に読めた）。他の月は見出しの「N月」がそのまま印になる */}
          {monthlyStats && (
            <span className="text-sm font-bold ml-1 whitespace-nowrap">
              {selectedMonth === seasonData.currentDate.month && <span className="text-gray-300 font-normal text-xs mr-1">今月</span>}
              <span className="text-green-400">{monthlyStats.wins}勝</span>
              <span className="text-red-400 ml-1">{monthlyStats.losses}敗</span>
              {monthlyStats.draws > 0 && <span className="text-gray-300 ml-1">{monthlyStats.draws}分</span>}
              <span className="text-gray-300 ml-1.5 font-normal text-xs">
                ({monthlyStats.winRate})
              </span>
            </span>
          )}
        </h2>
        {/* 日送りの置き場所。⚠ **この行に置くこと＝縦を増やさない**。
            月送りの ◀▶ が w-10 h-10 で既に行の高さを決めているので、
            同じ高さのボタンを横に足しても帯は1pxも伸びない。
            （以前ここに専用の進行バーを置いて、縦に長すぎるので撤去した。
            そのとき日送りはサイドバーの再クリックだけになり、
            「一番よく押す操作に押す場所が無い」状態に戻っていた。）
            ⚠ 月送り（見る月を変える）と日送り（世界を進める）は別の仕事なので、
            区切り線で分けて、▶ の字も日送り側には持たせない
            （同じ行に ▶ が2つ並ぶと、どちらが日を進めるのか読めなかった）。 */}
        <div className="flex items-center gap-1">
          <button onClick={() => setSelectedMonth(m => m > 1 ? m - 1 : 12)} title="前の月を見る" className="bg-gray-700/60 hover:bg-gray-600 text-gray-300 hover:text-white w-10 h-10 rounded-xl flex items-center justify-center text-base transition-all active:scale-90 border border-gray-600/30 hover:border-gray-500">◀</button>
          <button onClick={() => setSelectedMonth(m => m < 12 ? m + 1 : 1)} title="次の月を見る" className="bg-gray-700/60 hover:bg-gray-600 text-gray-300 hover:text-white w-10 h-10 rounded-xl flex items-center justify-center text-base transition-all active:scale-90 border border-gray-600/30 hover:border-gray-500">▶</button>
          <div className="w-px h-6 bg-gray-600/50 mx-1.5" aria-hidden="true" />
          <button
            onClick={startAutoAdvance}
            disabled={isSimulating || autoAdvanceLeft > 0 || daysToNextGame < 1}
            title={daysToNextGame === 0 ? '今日が試合の日です（「1日進める」で試合へ）'
              : daysToNextGame < 0 ? '次の試合が予定されていません'
              : `${daysToNextGame}日進めて、次の試合の前で止まります`}
            className="btn-secondary h-10 px-3 rounded-xl text-sm whitespace-nowrap transition-all active:scale-95"
          >
            次の試合まで{daysToNextGame > 1 && <span className="ml-1 text-xs opacity-70 tabular-nums">{daysToNextGame}日</span>}
          </button>
          <button
            onClick={() => handleProgressDate(1)}
            disabled={isSimulating || autoAdvanceLeft > 0}
            title="1日進める（Space か Enter キーでも進みます）"
            className="btn-primary h-10 px-4 rounded-xl text-sm whitespace-nowrap transition-all active:scale-95"
          >
            {/* 残りは「試合日まで」で数える（`autoAdvanceLeft` は試合日に呼ぶ1回分を含む） */}
            {autoAdvanceLeft > 1 ? `進行中… 残り${autoAdvanceLeft - 1}日` : autoAdvanceLeft === 1 ? '進行中…' : '1日進める'}
            {autoAdvanceLeft === 0 && <kbd aria-hidden="true" className={KEY_HINT_CLASS}>Space</kbd>}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-0.5 mb-1">
        {dayNames.map((name, i) => (
          <div key={i} className={`text-center text-xs font-bold py-1.5 rounded-md ${i === 0 ? 'text-red-400 bg-red-900/15' : i === 6 ? 'text-blue-400 bg-blue-900/15' : 'text-gray-300 bg-gray-800/50'}`}>{name}</div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-0.5">
        {calendarCells.map((cell, i) => {
          const showAsScheduled = cell.isToday;
          const colIdx = i % 7;
          const hasUserGame = cell.games?.some(g => g.home === userTeamName || g.away === userTeamName);
          const hasTournament = cell.tournamentEvents?.length > 0;
          const hasUserTournament = cell.tournamentEvents?.some(t => t.isUserMatch);
          return (
            <div key={i} className={`min-h-[62px] p-1 rounded-lg text-sm transition-all ${
              cell.day === null ? 'bg-transparent' :
              // ⚠ 「今日」は緑のベタ塗り＋グロー＋リングで、画面で一番強い要素だった。
              //    現在地は「次に押すもの」ではないので、サイドバー・タブと同じ
              //    アクセント（＝ここに居る）の語彙に揃える。
              //    ⚠ **この画面でアクセントを持つ「箱」はここだけ**にすること
              //    （見出しの日付にも同じ枠を付けたら、強い箱が2つになった）
              //    ⚠ 見出し行の「1日進める」は `.btn-primary`（塗り）でアクセントを持つが、
              //    これは別の役目（＝次に押すもの）で、この枠は輪郭だけの現在地なので
              //    競合しない。実機で並べて確認済み。増やすならここまで
              cell.isToday ? 'bg-[var(--accent-soft)] border border-[var(--accent)]' :
              hasUserTournament ? 'bg-yellow-900/30 border border-yellow-500/30 hover:border-yellow-400/40' :
              hasUserGame && !cell.games.some(g => g.result) ? 'bg-blue-900/30 border border-blue-500/20 hover:border-blue-400/40' :
              hasUserGame && cell.games.some(g => g.result) ? 'bg-gray-700/60 border border-gray-600/20' :
              hasTournament ? 'bg-orange-900/20 border border-orange-700/20' :
              colIdx === 0 ? 'bg-gray-800/60 hover:bg-gray-700/60' :
              colIdx === 6 ? 'bg-gray-800/60 hover:bg-gray-700/60' :
              'bg-gray-800/40 hover:bg-gray-700/50'
            }`}>
              {cell.day && (
                <>
                  <div className={`font-bold mb-0.5 text-xs leading-none ${cell.isToday ? 'text-accent' : colIdx === 0 ? 'text-red-400' : colIdx === 6 ? 'text-blue-400' : 'text-gray-200'}`}>{cell.day}</div>
                  {hasTournament && (
                    <div className="mb-0.5">
                      {(() => {
                        const getTournamentName = (type) => {
                          if (type?.startsWith('nihon_senshuken')) return '日本選手権';
                          if (type?.startsWith('club_senshuken')) return 'クラブ選手権';
                          if (type === 'regional_tournament') return '地域大会';
                          if (type === 'university_championship') return '大学選手権';
                          if (type === 'meiji_jingu') return '明治神宮';
                          return '都市対抗';
                        };
                        const isMainType = (type) => type === 'main' || type === 'nihon_senshuken' || type === 'club_senshuken' || type === 'university_championship' || type === 'meiji_jingu';
                        const userRegionEvents = cell.tournamentEvents.filter(t => t.isUserRegion || isMainType(t.type));
                        if (userRegionEvents.length === 0) {
                          const hasAnyDone = cell.tournamentEvents.some(t => t.done);
                          const name = getTournamentName(cell.tournamentEvents[0]?.type);
                          return <div className={`text-xs font-bold leading-tight ${hasAnyDone ? 'text-gray-400' : 'text-orange-400'}`}>{name}</div>;
                        }
                        const deduped = [];
                        const seen = new Set();
                        for (const t of userRegionEvents) {
                          const lbl = isMainType(t.type) ? (t.label || '本戦') : t.label || '予選';
                          const key = `${getTournamentName(t.type)}_${lbl}_${t.isUserMatch}`;
                          if (seen.has(key)) continue;
                          seen.add(key);
                          deduped.push(t);
                        }
                        return deduped.map((t, ti) => {
                          const rawLabel = isMainType(t.type) ? (t.label || '本戦') : t.label || '予選';
                          const tournamentCount = new Set(userRegionEvents.map(e => getTournamentName(e.type))).size;
                          const label = tournamentCount > 1 ? `${getTournamentName(t.type)} ${rawLabel}` : rawLabel;
                          const color = t.isUserMatch ? 'text-yellow-400' : t.done ? 'text-gray-400' : 'text-orange-400';
                          return <div key={ti} className={`text-xs font-bold leading-tight ${color}`}>{label}{t.isUserMatch ? '⚾' : ''}</div>;
                        });
                      })()}
                    </div>
                  )}
                  {cell.eventLabel && cell.games.length > 0 && (
                    <div className={`text-xs font-bold leading-tight mb-0.5 ${getEventColor(cell.eventLabel)}`}>{cell.eventLabel}</div>
                  )}
                  {cell.games.length > 0 ? (
                    <div className="space-y-0">
                      {cell.games.map((game, gIdx) => {
                        const awayShort = calendarLabel.get(game.away) || getTeamAbbreviation(game.away);
                        const homeShort = calendarLabel.get(game.home) || getTeamAbbreviation(game.home);
                        const fullTitle = `${getTeamAbbreviation(game.away)} - ${getTeamAbbreviation(game.home)}`;
                        const isUserInGame = game.home === userTeamName || game.away === userTeamName;
                        const leagueColor = !isTwoLeague ? '' :
                          (league1Teams.includes(game.home) && league1Teams.includes(game.away)) ? 'border-l border-blue-500/50 pl-0.5' :
                          (league2Teams.includes(game.home) && league2Teams.includes(game.away)) ? 'border-l border-orange-500/50 pl-0.5' :
                          'border-l border-green-500/50 pl-0.5';
                        if (showAsScheduled || !game.result) {
                          return <div key={gIdx} title={fullTitle} className={`text-xs leading-tight text-center font-medium whitespace-nowrap overflow-hidden ${isUserInGame ? 'text-yellow-300' : 'text-white'} ${leagueColor}`}>{awayShort}-{homeShort}</div>;
                        }
                        if (game.result?.cancelled) return null;
                        const awayWin = game.result.awayScore > game.result.homeScore;
                        const homeWin = game.result.homeScore > game.result.awayScore;
                        // ユーザーチームの勝敗を視覚的に
                        let userWon = null;
                        if (isUserInGame) {
                          if (game.home === userTeamName) userWon = homeWin;
                          else userWon = awayWin;
                        }
                        // プレーオフの通算成績を計算
                        let seriesInfo = null;
                        if (game.seriesId && game.phase === SEASON_PHASES.PLAYOFFS) {
                          const seriesGames = (seasonData.schedule || []).filter(g => g.seriesId === game.seriesId && g.result && !g.result?.cancelled);
                          const upToThis = seriesGames.filter(g => g.seriesGame <= game.seriesGame);
                          const homeTeamInSeries = (seasonData.schedule || []).find(g => g.seriesId === game.seriesId && g.seriesGame === 1)?.home || game.home;
                          let homeWins = 0, awayWins = 0;
                          upToThis.forEach(g => {
                            const hWon = g.result.homeScore > g.result.awayScore;
                            const isSeriesHome = g.home === homeTeamInSeries;
                            if ((hWon && isSeriesHome) || (!hWon && !isSeriesHome)) homeWins++;
                            else awayWins++;
                          });
                          seriesInfo = `${homeWins}-${awayWins}`;
                        }
                        return (
                          <div key={gIdx} title={fullTitle} className={`leading-tight text-center ${leagueColor}`}>
                            <div className="text-xs whitespace-nowrap overflow-hidden">
                              <span className={awayWin ? 'text-green-400 font-bold' : 'text-gray-300'}>{awayShort}</span>
                              <span className="text-white mx-px font-mono text-xs">{game.result.awayScore}-{game.result.homeScore}</span>
                              <span className={homeWin ? 'text-green-400 font-bold' : 'text-gray-300'}>{homeShort}</span>
                            </div>
                            {isUserInGame && userWon !== null && (
                              <div className={`text-xs font-bold ${userWon ? 'text-green-400' : 'text-red-400'}`}>{userWon ? '○' : '●'}</div>
                            )}
                            {seriesInfo && <div className="text-xs text-yellow-400 font-mono">{seriesInfo}</div>}
                          </div>
                        );
                      })}
                    </div>
                  ) : cell.eventLabel ? (
                    <div className={`text-xs font-bold leading-tight mt-0.5 ${getEventColor(cell.eventLabel)}`}>{cell.eventLabel}</div>
                  ) : (
                    <div className="text-xs text-gray-400">-</div>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default CalendarCard;
