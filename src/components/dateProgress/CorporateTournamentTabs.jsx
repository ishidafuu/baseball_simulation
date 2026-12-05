// 日程画面の右列（社会人モード）: 自チームが出る大会（地域・都市対抗・日本選手権・クラブ選手権）のタブとトーナメント表。
// DateProgressScreen.jsx から切り出した。
import { RANK_COLORS } from '../../utils/constants.js';
import { getRoundName, getUserNextMatch } from '../../corporate/toshitaikou.js';
import { renderBracketWithLines as renderBracketWithLinesImpl } from './bracketRenderer.jsx';

const CorporateTournamentTabs = ({ seasonData, userTeamName, activeTournamentTab, setActiveTournamentTab, selectedRegionTab, setSelectedRegionTab, selectedBracketTab, setSelectedBracketTab, selectedRtRegionTab, setSelectedRtRegionTab }) => {
  // ブラケット描画は bracketRenderer.jsx（userTeamName を渡す薄いラッパー）
  const renderBracketWithLines = (bracket, teamDefsMap = null) =>
    renderBracketWithLinesImpl(bracket, teamDefsMap, userTeamName);

  const td = seasonData.toshitaikou;
  const rtData = seasonData.regionalTournament;
  const ns = seasonData.nihonSenshuken;
  const cs = seasonData.clubSenshuken;

  // 利用可能なトーナメントタブを構築（時系列順）
  const tournamentTabs = [];
  if (rtData?.generated) tournamentTabs.push({ key: 'regional', label: '地域', color: 'green', done: rtData.phase === 'done' });
  if (td?.generated) {
    if (td.mainTournament) tournamentTabs.push({ key: 'toshitaikou_main', label: '都市対抗 本戦', color: 'yellow', done: !!td.mainDone });
    else tournamentTabs.push({ key: 'toshitaikou', label: '都市対抗 予選', color: 'blue', done: !!td.qualifiersDone });
  }
  if (ns?.generated) tournamentTabs.push({ key: 'senshuken', label: '日本選手権', color: 'red', done: ns.phase === 'done' });
  if (cs?.generated) tournamentTabs.push({ key: 'club', label: 'クラブ選手権', color: 'purple', done: cs.phase === 'done' });

  // 自動選択: 最新の未完了タブ（なければ最後のタブ）
  const autoTab = tournamentTabs.find(t => !t.done)?.key || tournamentTabs[tournamentTabs.length - 1]?.key || null;
  const curTab = (activeTournamentTab && tournamentTabs.some(t => t.key === activeTournamentTab)) ? activeTournamentTab : autoTab;

  const borderColors = { green: 'border-green-700/30', blue: 'border-blue-700/30', yellow: 'border-yellow-700/30', red: 'border-red-700/30', purple: 'border-purple-700/30' };

  // ヘルパー: ブラケット＋ユーザー試合情報の描画
  const themeBg = { green: 'bg-green-900/30', yellow: 'bg-yellow-900/30', red: 'bg-red-900/30', purple: 'bg-purple-900/30', blue: 'bg-blue-900/30' };
  const themeBorder = { green: 'border-green-700/50', yellow: 'border-yellow-700/50', red: 'border-red-700/50', purple: 'border-purple-700/50', blue: 'border-blue-700/50' };
  const themeText = { green: 'text-green-400', yellow: 'text-yellow-400', red: 'text-red-400', purple: 'text-purple-400', blue: 'text-blue-400' };
  const renderBracketPanel = (bracket, teamDefsMap, themeColor, champion, runnerUp, userMatch) => (
    <div>
      {champion && (
        <div className={`${themeBg[themeColor]} border ${themeBorder[themeColor]} rounded-lg p-2 mb-2 text-center`}>
          <div className={`${themeText[themeColor]} font-bold`}>優勝: {champion}</div>
          {runnerUp && <div className="text-gray-300 text-xs">準優勝: {runnerUp}</div>}
        </div>
      )}
      {bracket && renderBracketWithLines(bracket, teamDefsMap)}
      {userMatch && (() => {
        const md = bracket?.matchDates?.[userMatch.roundIdx]?.[userMatch.matchIdx] || bracket?.roundDates?.[userMatch.roundIdx];
        const ds = md ? `${md.month}/${md.day}` : '';
        return (
          <div className={`mt-2 ${themeBg[themeColor]} border ${themeBorder[themeColor]} rounded-lg p-2`}>
            <div className={`text-xs ${themeText[themeColor]} font-bold mb-1 flex items-center gap-1`}>
              <span>{getRoundName(bracket, userMatch.roundIdx)} - あなたの試合</span>
              {ds && <span className="text-gray-300 font-normal">({ds})</span>}
            </div>
            <span className="text-sm text-white font-bold">
              {userTeamName} vs {userMatch.match.team1 === userTeamName ? userMatch.match.team2 : userMatch.match.team1}
            </span>
          </div>
        );
      })()}
    </div>
  );

  // 日本選手権・クラブ選手権の地区予選: 自分の次の試合（勝者側を先に、無ければ敗者復活）
  const renderQualifierNext = (q, themeColor) => {
    const umMain = getUserNextMatch(q.mainBracket, userTeamName);
    const umLosers = !umMain && q.losersBracket ? getUserNextMatch(q.losersBracket, userTeamName) : null;
    const um = umMain || umLosers;
    if (!um) return null;
    const bk = umMain ? q.mainBracket : q.losersBracket;
    const md = bk?.matchDates?.[um.roundIdx]?.[um.matchIdx] || bk?.roundDates?.[um.roundIdx];
    const ds = md ? `${md.month}/${md.day}` : '';
    return (
      <div className={`mt-2 ${themeBg[themeColor]} border ${themeBorder[themeColor]} rounded-lg p-2`}>
        <div className={`text-xs ${themeText[themeColor]} font-bold mb-1`}>{umLosers ? '敗者復活 ' : ''}{getRoundName(bk, um.roundIdx)} - あなたの試合 {ds && <span className="text-gray-300 font-normal">({ds})</span>}</div>
        <span className="text-sm text-white font-bold">{userTeamName} vs {um.match.team1 === userTeamName ? um.match.team2 : um.match.team1}</span>
      </div>
    );
  };

  // 各タブの中身
  const renderTabContent = () => {
    if (curTab === 'regional' && rtData?.generated) {
      const rtBrackets = rtData.brackets || {};
      const rtRegionIds = Object.keys(rtBrackets);
      const rtActiveRegion = selectedRtRegionTab || rtData.userRegionId || rtRegionIds[0];
      const rtActiveQ = rtBrackets[rtActiveRegion];
      const rtUserNext = rtActiveRegion === rtData.userRegionId && rtActiveQ ? getUserNextMatch(rtActiveQ.bracket, userTeamName) : null;
      return (<>
        <div className="flex flex-wrap gap-1 mb-2">
          {rtRegionIds.map(rid => {
            const rq = rtBrackets[rid]; const isUser = rid === rtData.userRegionId; const isActive = rid === rtActiveRegion;
            return (<button key={rid} onClick={() => setSelectedRtRegionTab(rid)}
              className={`px-1.5 py-0.5 rounded text-xs font-bold transition ${isActive ? 'seg-on' : isUser ? 'seg ring-1 ring-cyan-700/60' : rq.phase === 'done' ? 'seg opacity-60' : 'seg'}`}>
              {rq.regionName}{isUser ? '*' : ''}
            </button>);
          })}
        </div>
        {rtActiveQ && renderBracketPanel(rtActiveQ.bracket, rtActiveQ.teamDefsMap, 'green', rtActiveQ.champion, null, rtUserNext)}
      </>);
    }
    if (curTab === 'toshitaikou' && td?.generated) {
      const qualifiers = td.qualifiers || {};
      const regionIds = Object.keys(qualifiers);
      const activeRegion = selectedRegionTab || td.userRegionId || regionIds[0];
      const activeQ = qualifiers[activeRegion];
      const umMain = activeRegion === td.userRegionId && activeQ ? getUserNextMatch(activeQ.mainBracket, userTeamName) : null;
      const umLosers = activeRegion === td.userRegionId && activeQ?.losersBracket ? getUserNextMatch(activeQ.losersBracket, userTeamName) : null;
      const um = umMain || umLosers;
      const umBracket = umMain ? activeQ?.mainBracket : activeQ?.losersBracket;
      const hasLosers = !!activeQ?.losersBracket;
      const showingLosers = hasLosers && selectedBracketTab === 'losers';
      return (<>
        <div className="flex flex-wrap gap-1 mb-2">
          {regionIds.map(rid => {
            const q = qualifiers[rid]; const isUser = rid === td.userRegionId; const isActive = rid === activeRegion;
            return (<button key={rid} onClick={() => { setSelectedRegionTab(rid); setSelectedBracketTab('main'); }}
              className={`px-1.5 py-0.5 rounded text-xs font-bold transition ${isActive ? 'seg-on' : isUser ? 'seg ring-1 ring-cyan-700/60' : q.phase === 'done' ? 'seg opacity-60' : 'seg'}`}>
              {q.regionName}{isUser ? '*' : ''}
            </button>);
          })}
        </div>
        {activeQ && (<div>
          <div className="flex justify-between items-center mb-1">
            <span className="text-xs text-gray-300">{activeQ.regionName} ({activeQ.slots}枠)</span>
            {activeQ.phase === 'done' && <span className="text-xs text-green-400">予選終了</span>}
          </div>
          {hasLosers && (
            <div className="flex gap-1 mb-2">
              <button onClick={() => setSelectedBracketTab('main')} className={`px-2 py-0.5 rounded text-xs font-bold transition ${!showingLosers ? 'seg-on' : 'seg'}`}>地区予選</button>
              <button onClick={() => setSelectedBracketTab('losers')} className={`px-2 py-0.5 rounded text-xs font-bold transition ${showingLosers ? 'seg-on' : 'seg'}`}>敗者復活</button>
            </div>
          )}
          {showingLosers ? renderBracketWithLines(activeQ.losersBracket, activeQ.teamDefsMap) : renderBracketWithLines(activeQ.mainBracket, activeQ.teamDefsMap)}
          {um && (() => {
            const md = umBracket?.matchDates?.[um.roundIdx]?.[um.matchIdx] || umBracket?.roundDates?.[um.roundIdx];
            const ds = md ? `${md.month}/${md.day}` : '';
            const lp = umLosers && !umMain ? '敗者復活 ' : '';
            return (<div className="mt-2 bg-yellow-900/30 border border-yellow-700/50 rounded-lg p-2">
              <div className="text-xs text-yellow-400 font-bold mb-1">{lp}{getRoundName(umBracket, um.roundIdx)} - あなたの試合 {ds && <span className="text-gray-300 font-normal">({ds})</span>}</div>
              <span className="text-sm text-white font-bold">{userTeamName} vs {um.match.team1 === userTeamName ? um.match.team2 : um.match.team1}</span>
            </div>);
          })()}
          {activeQ.qualifiedTeams?.length > 0 && (
            <div className="mt-2 bg-green-900/20 border border-green-700/30 rounded-lg p-2">
              <div className="text-xs text-green-400 font-bold mb-0.5">本戦出場</div>
              <div className="flex flex-wrap gap-x-2">{activeQ.qualifiedTeams.map((name, i) => {
                const def = activeQ.teamDefsMap[name];
                return (<span key={i} className="text-xs"><span className={`font-bold ${RANK_COLORS[def?.rank] || ''}`}>{def?.rank}</span><span className={name === userTeamName ? 'text-yellow-300 font-bold' : 'text-gray-300'}> {name}</span></span>);
              })}</div>
            </div>
          )}
        </div>)}
      </>);
    }
    if (curTab === 'toshitaikou_main' && td?.mainTournament) {
      const mt = td.mainTournament;
      const um = !td.mainDone ? getUserNextMatch(mt.bracket, userTeamName) : null;
      return renderBracketPanel(mt.bracket, mt.teamDefsMap, 'yellow', td.mainDone ? td.champion : null, td.mainDone ? td.runnerUp : null, um);
    }
    if (curTab === 'senshuken' && ns?.generated) {
      const nsMainBracket = ns.mainTournament?.bracket;
      const nsMainTeamDefs = ns.mainTournament?.teamDefsMap;
      const nsDone = ns.phase === 'done';
      if (nsMainBracket) {
        const um = !nsDone ? getUserNextMatch(nsMainBracket, userTeamName) : null;
        return renderBracketPanel(nsMainBracket, nsMainTeamDefs, 'red', nsDone ? ns.champion : null, nsDone ? ns.runnerUp : null, um);
      }
      if (ns.userRegionId && ns.qualifiers?.[ns.userRegionId]) {
        const q = ns.qualifiers[ns.userRegionId];
        return (<div>
          <div className="text-xs text-red-300 font-bold mb-1">{q.regionName}地区予選 ({q.slots}枠)</div>
          {renderBracketWithLines(q.mainBracket, q.teamDefsMap)}
          {q.losersBracket && (<div className="mt-1"><div className="text-xs text-orange-300 font-bold mb-1">敗者復活</div>{renderBracketWithLines(q.losersBracket, q.teamDefsMap)}</div>)}
          {renderQualifierNext(q, 'red')}
          {q.qualifiedTeams?.length > 0 && (<div className="mt-2 bg-green-900/20 border border-green-700/30 rounded-lg p-2"><div className="text-xs text-green-400 font-bold mb-0.5">本戦出場</div><div className="flex flex-wrap gap-x-2">{q.qualifiedTeams.map((n2, i) => <span key={i} className={`text-xs ${n2 === userTeamName ? 'text-yellow-300 font-bold' : 'text-gray-300'}`}>{n2}</span>)}</div></div>)}
        </div>);
      }
      return <div className="text-gray-400 text-xs text-center py-2">予選進行中...</div>;
    }
    if (curTab === 'club' && cs?.generated) {
      const csMainBracket = cs.mainTournament?.bracket;
      const csMainTeamDefs = cs.mainTournament?.teamDefsMap;
      const csDone = cs.phase === 'done';
      if (csMainBracket) {
        const um = !csDone ? getUserNextMatch(csMainBracket, userTeamName) : null;
        return renderBracketPanel(csMainBracket, csMainTeamDefs, 'purple', csDone ? cs.champion : null, csDone ? cs.runnerUp : null, um);
      }
      if (cs.userRegionId && cs.qualifiers?.[cs.userRegionId]) {
        const q = cs.qualifiers[cs.userRegionId];
        return (<div>
          <div className="text-xs text-purple-300 font-bold mb-1">{q.regionName}地区予選 ({q.slots}枠)</div>
          {renderBracketWithLines(q.mainBracket, q.teamDefsMap)}
          {q.losersBracket && (<div className="mt-1"><div className="text-xs text-orange-300 font-bold mb-1">敗者復活</div>{renderBracketWithLines(q.losersBracket, q.teamDefsMap)}</div>)}
          {renderQualifierNext(q, 'purple')}
        </div>);
      }
      return <div className="text-gray-400 text-xs text-center py-2">予選進行中...</div>;
    }
    // スケジュール表示（タブなし時）
    return (
      <div className="space-y-2 text-sm">
        <div className="flex justify-between text-gray-300"><span>4月〜5月</span><span>地域トーナメント</span></div>
        <div className="flex justify-between text-gray-300"><span>5月〜6月</span><span>都市対抗 地区予選</span></div>
        <div className="flex justify-between text-gray-300"><span>7月</span><span>都市対抗 本戦</span></div>
        <div className="flex justify-between text-gray-300"><span>9月</span><span>日本選手権/クラブ選手権 予選</span></div>
        <div className="flex justify-between text-gray-300"><span>10月</span><span>本戦 / NPBドラフト</span></div>
        <div className="flex justify-between text-gray-300"><span>11月</span><span>退団・スカウト</span></div>
      </div>
    );
  };

  const curTabDef = tournamentTabs.find(t => t.key === curTab);
  return (
    <div className={`bg-gradient-to-b from-gray-800 to-gray-900 rounded-2xl p-3 shadow-xl border ${borderColors[curTabDef?.color] || 'border-gray-700/30'}`}>
      {tournamentTabs.length > 0 ? (
        <>
        <div className="flex flex-wrap gap-1 mb-2">
          {tournamentTabs.map(tab => {
            const active = tab.key === curTab;
            return (
              <button key={tab.key} onClick={() => setActiveTournamentTab(tab.key)}
                className={`px-2 py-1 rounded-lg text-xs font-bold transition ${
                  /* ⚠ 選択色をデータ配列(`tabColors`)に持たせていたので大会ごとに
                     緑/青/黄/赤/紫 とバラバラだった（CLAUDE.md「色をデータ配列に
                     持たせない」）。しかも `text-white` が bg-green-600 の上で 3.3:1。
                     共有語彙の `.seg` / `.seg-on` に揃える。大会の識別色は
                     カードの枠(`borderColors`)が引き続き持つ */
                  active ? 'seg-on' : tab.done ? 'seg opacity-70' : 'seg'
                }`}>
                {tab.label}{tab.done ? ' ✓' : ''}
              </button>
            );
          })}
        </div>
        {renderTabContent()}
        </>
      ) : (
        <>
        <h2 className="text-base font-bold text-white flex items-center gap-2 mb-2"><span>📅</span> 年間スケジュール</h2>
        {renderTabContent()}
        </>
      )}
    </div>
  );
};

export default CorporateTournamentTabs;
