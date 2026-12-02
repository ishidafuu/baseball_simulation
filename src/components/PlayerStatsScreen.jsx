import React, { useState, useMemo } from 'react';
import { ScreenShell, ScreenHeader } from './GameUIComponents.jsx';
import { TEAMS_DATA } from '../teams-data.js';
import { formatInnings } from '../utils/physics.js';
import { checkNPBDraftEligibility } from '../season/yearProgressionSystem.js';
import { qualifiedPA, qualifiedOuts as qualifiedOutsFor, plateAppearances } from '../season/seasonManager.js';
import { withDepartedPlayers } from '../season/departedStats.js';
import { SegmentBar, Segments } from './SoloSegments.jsx';
import { eraOf } from '../utils/pitchingRates.js';

// 表に出す人数。初めは20人、「続きを表示」で50人ずつ足す（S2。以前は上位20人で止まり、
// 21位より下を見る手段が無かった）。「全員を表示」は重くならない人数（下の値）までだけ出す
const FIRST_ROWS = 20;
const MORE_ROWS = 50;
const SHOW_ALL_MAX = 500;
// ⚠ 見出しは表を下へ送っても上に残す（S7）。窓（ページ）のスクロールに付けるので、
//    表の入れ物は横に送らない幅（xl 以上）では overflow を付けない（付けると sticky が効かない）
const TABLE_BOX = 'overflow-x-auto xl:overflow-visible';
const HEAD_CELL = 'sticky top-0 z-10 bg-surface-2';

/** 上位◯人の下に出す「続きを表示」（S2）。カード（bg-surface-2）の上に載る */
const MoreRows = ({ total, shown, setShown }) => {
  if (shown >= total) return null;
  const rest = total - shown;
  return (
    <div className="flex items-center justify-center gap-2 pt-3" data-testid="stats-more">
      <span className="text-xs text-gray-300 tabular-nums">あと{rest}人</span>
      <button type="button" onClick={() => setShown(shown + MORE_ROWS)} className="btn-secondary text-xs px-3 py-1 rounded">
        続きを表示（{Math.min(MORE_ROWS, rest)}人）
      </button>
      {total <= SHOW_ALL_MAX && rest > MORE_ROWS && (
        <button type="button" onClick={() => setShown(total)} className="btn-secondary text-xs px-3 py-1 rounded">
          全員を表示
        </button>
      )}
    </div>
  );
};

const PlayerStatsScreen = ({ seasonData, allTeams, userTeamName }) => {
  const [statsTab, setStatsTab] = useState('season');
  const [statsType, setStatsType] = useState('batting');
  // ⚠ 既定は「自リーグ」「規定到達者のみ」。世界の全選手（実測で約18,000人）から
  //    上位20人を出していたので、大学モードでも社会人クラブの選手が並び、
  //    1打数1安打の打率1.000が上位を埋めて、自チームの選手が1人も出なかった。
  const [scope, setScope] = useState('league');          // 'team' | 'league' | 'all'
  const [qualifiedOnly, setQualifiedOnly] = useState(true);
  const [battingSortKey, setBattingSortKey] = useState('avg');
  const [battingSortDir, setBattingSortDir] = useState('desc');
  const [pitchingSortKey, setPitchingSortKey] = useState('era');
  const [pitchingSortDir, setPitchingSortDir] = useState('asc');
  // 表に出す人数（範囲・区分・並べ替えを変えたら初めの20人に戻す）
  const [rowLimit, setRowLimit] = useState(FIRST_ROWS);
  const listKey = [statsTab, statsType, scope, qualifiedOnly, battingSortKey, battingSortDir, pitchingSortKey, pitchingSortDir].join('|');
  const [limitKey, setLimitKey] = useState(listKey);
  if (limitKey !== listKey) {
    setLimitKey(listKey);
    setRowLimit(FIRST_ROWS);
  }

  const SCOPES = [['team', '自チーム'], ['league', '自リーグ'], ['all', '全体']];
  const scopeLabel = SCOPES.find(([k]) => k === scope)?.[1] || '全体';

  const getAllPlayerStats = () => {
    const seen = new Set();
    const allPlayers = [];
    Object.keys(TEAMS_DATA || {}).forEach(teamName => {
      const team = TEAMS_DATA[teamName];
      team.players.forEach(player => {
        if (player.id != null && seen.has(player.id)) return;
        if (player.id != null) seen.add(player.id);
        // ⚠ 表示名（`team.name`）と `TEAMS_DATA` のキーは別物として扱うこと。
        //    順位表の `team` も `userTeamName` もキーのほうなので、
        //    絞り込みは `teamKey` で行い、表示だけ `teamName` を使う
        allPlayers.push({ ...player, teamName: team.name, teamKey: teamName });
      });
    });
    return allPlayers;
  };

  // 自リーグ＝順位表に載っているチーム。
  // ⚠ `settings.teamNames` は社会人／大学モードでは自チームしか持たないので使えない
  //    （日程進行の個人成績ランキングも同じ理由で順位表から作っている）。
  const leagueTeamSet = useMemo(() => {
    const s = new Set((seasonData?.standings || []).map(x => x.team));
    (seasonData?.springStandings || []).forEach(x => s.add(x.team));
    return s;
  }, [seasonData?.standings, seasonData?.springStandings]);

  // 規定打席・規定投球回。⚠ 式は `seasonManager` に一本化されている。
  //    ここで別に持つと「ランキング1位」と「◯◯王」が別人になる（過去にそうなっていた）。
  const totalGames = seasonData?.settings?.gamesPerSeason || 60;
  const seasonProgress = useMemo(() => {
    const played = (seasonData?.standings || []).map(s => s.gamesPlayed || 0);
    return Math.min(Math.max(...played, 1) / totalGames, 1);
  }, [seasonData?.standings, totalGames]);
  const qualifiedAB = qualifiedPA(totalGames, seasonProgress);
  const qualifiedOuts = qualifiedOutsFor(totalGames, seasonProgress);

  // ⚠ 規定は**シーズンの値**なので通算には当てはめない（通算では絞り込みを無効にする）
  const canFilterQualified = statsTab === 'season';
  const applyQualified = qualifiedOnly && canFilterQualified;

  const inScope = (p) => {
    if (scope === 'team') return p.teamKey === userTeamName;
    if (scope === 'league') return leagueTeamSet.size === 0 || leagueTeamSet.has(p.teamKey);
    return true;
  };

  // ⚠ シーズンの表には、その年に名簿を離れた選手（戦力外・指名・退団）も足す。名簿から集計する
  //    だけだと、年度の終わりを待たずにその年の成績ごと消えていた（`departedStats.js`）
  const allPlayers = (statsTab === 'season'
    ? withDepartedPlayers(getAllPlayerStats(), seasonData)
    : getAllPlayerStats()
  ).filter(inScope);

  const handleBattingSort = (key) => {
    if (battingSortKey === key) {
      setBattingSortDir(battingSortDir === 'asc' ? 'desc' : 'asc');
    } else {
      setBattingSortKey(key);
      setBattingSortDir(['strikeouts', 'errors'].includes(key) ? 'asc' : 'desc');
    }
  };

  const handlePitchingSort = (key) => {
    if (pitchingSortKey === key) {
      setPitchingSortDir(pitchingSortDir === 'asc' ? 'desc' : 'asc');
    } else {
      setPitchingSortKey(key);
      setPitchingSortDir(['era', 'runsAllowed', 'walks', 'whip'].includes(key) ? 'asc' : 'desc');
    }
  };

  const getCombinedCareer = (p, type) => {
    const career = p.careerStats?.[type] || {};
    const season = p.seasonStats?.[type] || {};
    const combined = {};
    const keys = new Set([...Object.keys(career), ...Object.keys(season)]);
    keys.forEach(key => { combined[key] = (career[key] || 0) + (season[key] || 0); });
    return combined;
  };

  const battingRanked = allPlayers
    .filter(p => {
      const stats = statsTab === 'season' ? p.seasonStats?.batting : getCombinedCareer(p, 'batting');
      if (!stats || !(stats.atBats > 0)) return false;
      if (applyQualified && plateAppearances(stats) < qualifiedAB) return false;
      return true;
    })
    .map(p => {
      const stats = statsTab === 'season' ? p.seasonStats.batting : getCombinedCareer(p, 'batting');
      const avg = stats.atBats > 0 ? (stats.hits / stats.atBats) : 0;
      const pa = plateAppearances(stats);
      const obp = pa > 0 ? ((stats.hits + (stats.walks || 0) + (stats.hitByPitch || 0)) / pa) : 0;
      const singles = stats.hits - (stats.doubles || 0) - (stats.triples || 0) - stats.homeruns;
      const slg = stats.atBats > 0 ? ((singles + (stats.doubles || 0) * 2 + (stats.triples || 0) * 3 + stats.homeruns * 4) / stats.atBats) : 0;
      const ops = obp + slg;
      const fieldingPct = (stats.fieldingChances || 0) > 0 ? ((stats.fieldingChances - (stats.errors || 0)) / stats.fieldingChances) : 0;
      return { ...p, stats, pa, avg, obp, slg, ops, fieldingPct };
    })
    .sort((a, b) => {
      let valA, valB;
      if (battingSortKey === 'pa') { valA = a.pa; valB = b.pa; }
      else if (battingSortKey === 'avg') { valA = a.avg; valB = b.avg; }
      else if (battingSortKey === 'ops') { valA = a.ops; valB = b.ops; }
      else if (battingSortKey === 'obp') { valA = a.obp; valB = b.obp; }
      else if (battingSortKey === 'fieldingPct') { valA = a.fieldingPct; valB = b.fieldingPct; }
      else { valA = a.stats[battingSortKey] || 0; valB = b.stats[battingSortKey] || 0; }
      return battingSortDir === 'asc' ? valA - valB : valB - valA;
    });
  const battingStats = battingRanked.slice(0, rowLimit);

  const pitchingRanked = allPlayers
    .filter(p => {
      const stats = statsTab === 'season' ? p.seasonStats?.pitching : getCombinedCareer(p, 'pitching');
      if (!stats || !(stats.inningsPitched > 0)) return false;
      if (applyQualified && stats.inningsPitched < qualifiedOuts) return false;
      return true;
    })
    .map(p => {
      const stats = statsTab === 'season' ? p.seasonStats.pitching : getCombinedCareer(p, 'pitching');
      const era = eraOf(stats) ?? 0;
      const ip = formatInnings(stats.inningsPitched);
      const innings = stats.inningsPitched / 3;
      const whip = innings > 0 ? ((stats.walks || 0) + (stats.hits || 0)) / innings : 0;
      const kbb = (stats.walks || 0) > 0 ? (stats.strikeouts / stats.walks) : stats.strikeouts > 0 ? 99.9 : 0;
      return { ...p, stats, era, ip, whip, kbb };
    })
    .sort((a, b) => {
      let valA, valB;
      if (pitchingSortKey === 'era') { valA = a.era; valB = b.era; }
      else if (pitchingSortKey === 'whip') { valA = a.whip; valB = b.whip; }
      else if (pitchingSortKey === 'kbb') { valA = a.kbb; valB = b.kbb; }
      else if (pitchingSortKey === 'inningsPitched') { valA = a.stats.inningsPitched || 0; valB = b.stats.inningsPitched || 0; }
      else { valA = a.stats[pitchingSortKey] || 0; valB = b.stats[pitchingSortKey] || 0; }
      return pitchingSortDir === 'asc' ? valA - valB : valB - valA;
    });
  const pitchingStats = pitchingRanked.slice(0, rowLimit);

  const SortableHeader = ({ label, sortKey, currentKey, currentDir, onClick, align = 'right' }) => (
    <th
      className={`${HEAD_CELL} py-1.5 px-1.5 text-${align} cursor-pointer hover:bg-gray-700 transition text-xs ${currentKey === sortKey ? 'text-yellow-400' : 'text-gray-300'}`}
      onClick={() => onClick(sortKey)}
    >
      {label} {currentKey === sortKey && (currentDir === 'asc' ? '▲' : '▼')}
    </th>
  );

  // --- 成長グラフ用データ ---
  const GROWTH_STATS_FIELDER = [
    { key: 'meet',    label: 'ミート',  color: '#60a5fa' },
    { key: 'power',   label: 'パワー',  color: '#f87171' },
    { key: 'speed',   label: '走力',    color: '#34d399' },
    { key: 'defense', label: '守備',    color: '#a78bfa' },
  ];
  const GROWTH_STATS_PITCHER = [
    { key: 'velocity', label: '球速',   color: '#f87171' },
    { key: 'control',  label: '制球',   color: '#60a5fa' },
    { key: 'stamina',  label: 'スタミナ',color: '#34d399' },
  ];

  const Sparkline = ({ history, statKey, color, width = 80, height = 28 }) => {
    if (!history || history.length < 2) return <span className="text-gray-400 text-xs">-</span>;
    const vals = history.map(h => h[statKey] || 0);
    const min = Math.max(0, Math.min(...vals) - 5);
    const max = Math.min(100, Math.max(...vals) + 5);
    const range = max - min || 1;
    const pts = vals.map((v, i) => {
      const x = (i / (vals.length - 1)) * width;
      const y = height - ((v - min) / range) * height;
      return `${x},${y}`;
    }).join(' ');
    const last = vals[vals.length - 1];
    const prev = vals[vals.length - 2];
    const delta = last - prev;
    return (
      <div className="flex items-center gap-1.5">
        <svg width={width} height={height} className="shrink-0">
          <polyline points={pts} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" />
          {vals.map((v, i) => (
            <circle key={i} cx={(i / (vals.length - 1)) * width} cy={height - ((v - min) / range) * height}
              r="2" fill={i === vals.length - 1 ? color : 'transparent'} />
          ))}
        </svg>
        <span className="text-xs font-semibold" style={{ color }}>{last}</span>
        {delta !== 0 && (
          <span className={`text-xs ${delta > 0 ? 'text-green-400' : 'text-red-400'}`}>
            {delta > 0 ? `+${delta}` : delta}
          </span>
        )}
      </div>
    );
  };

  const growthPlayers = userTeamName
    ? (allTeams[userTeamName]?.players || Object.values(TEAMS_DATA || {})[0]?.players || [])
    : [];

  return (
    <ScreenShell>
      {/* ⚠ 切り替えはチーム情報と同じオンラインの丸い切り替え（X2。`SoloSegments.jsx`） */}
      <ScreenHeader title="選手成績" right={
        <SegmentBar>
          <Segments
            label="成績の期間"
            value={statsTab}
            onChange={setStatsTab}
            items={[{ id: 'season', label: 'シーズン' }, { id: 'career', label: '通算' }, { id: 'growth', label: '成長' }]}
          />
          {statsTab !== 'growth' && (
            <Segments
              label="野手と投手"
              value={statsType}
              onChange={setStatsType}
              items={[{ id: 'batting', label: '野手' }, { id: 'pitching', label: '投手' }]}
            />
          )}
        </SegmentBar>
      } />

      {/* 絞り込み。⚠ **この画面の既定が「全世界の上位20人」だった**ことが
          「数字が多くて把握しきれない」の正体なので、ここは常に見えるところに置く
          （ヘッダー右はタブで埋まっているため、表の上に1行だけ足す）。 */}
      {statsTab !== 'growth' && (
        <div className="flex items-center flex-wrap gap-1.5 mb-2 px-1">
          {/* ⚠ この行は地色（明るい紙）の上に直に載る。補足の文字は text-ink-sub
              （text-gray-400/500 は紙の上で 1.0:1 前後になり、見えなかった） */}
          <span className="text-xs text-ink-sub mr-0.5">範囲</span>
          <SegmentBar>
            <Segments label="範囲" value={scope} onChange={setScope} items={SCOPES.map(([id, label]) => ({ id, label }))} />
            <Segments
              label="規定"
              value={applyQualified ? 'qualified' : 'any'}
              onChange={(id) => setQualifiedOnly(id === 'qualified')}
              items={[
                {
                  id: 'qualified',
                  label: '規定到達者のみ',
                  disabled: !canFilterQualified,
                  title: canFilterQualified
                    ? '規定打席・規定投球回に届いた選手だけを出す'
                    : '規定はシーズンの値なので、通算成績には当てはめません',
                },
                { id: 'any', label: '規定に届かない選手も' },
              ]}
            />
          </SegmentBar>
          {applyQualified ? (
            <span className="text-xs text-ink-sub tabular-nums ml-1">
              規定打席 {qualifiedAB} / 規定投球回 {(qualifiedOuts / 3).toFixed(1)}
            </span>
          ) : canFilterQualified ? null : (
            <span className="text-xs text-ink-sub ml-1">通算では規定を使いません</span>
          )}
        </div>
      )}

      {statsTab === 'growth' && (
        <div className="bg-surface-2 rounded-xl border border-gray-700/50 overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-700/50">
            <h2 className="text-sm font-semibold text-white">自チーム選手 能力成長履歴</h2>
            <p className="text-xs text-gray-300 mt-0.5">キャンプを終えたときの能力を記録して、前の年と比べます。</p>
          </div>
          {growthPlayers.length === 0 ? (
            <div className="py-12 text-center text-gray-300 text-sm">選手データがありません</div>
          ) : !growthPlayers.some((p) => (p.growthHistory || []).length >= 2) ? (
            /* ⚠ 1年目は比べる記録が無いので、全行に「2年目以降」を並べず案内1枚にする（S12） */
            <div className="py-12 px-4 text-center" data-testid="growth-first-year">
              <p className="text-sm font-bold text-gray-100">2年目のキャンプが終わると、ここに伸びが出ます。</p>
              <p className="text-xs text-gray-300 mt-1">キャンプを終えるたびに能力を記録して、前の年と比べた伸びを選手ごとに並べます。</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="tabular-nums w-full text-xs text-left">
                <thead>
                  <tr className="bg-surface-2 border-b border-gray-700/50 text-xs text-gray-300">
                    <th className="py-2 px-3 font-medium">選手</th>
                    <th className="py-2 px-2 font-medium">守備</th>
                    <th className="py-2 px-2 font-medium text-center">齢</th>
                    <th className="py-2 px-2 font-medium text-blue-400/80">ミート</th>
                    <th className="py-2 px-2 font-medium text-red-400/80">パワー</th>
                    <th className="py-2 px-2 font-medium text-green-400/80">走力</th>
                    <th className="py-2 px-2 font-medium text-purple-400/80">守備</th>
                    <th className="py-2 px-2 font-medium text-red-400/80 border-l border-gray-700/40">球速</th>
                    <th className="py-2 px-2 font-medium text-blue-400/80">制球</th>
                    <th className="py-2 px-2 font-medium text-green-400/80">スタミナ</th>
                    <th className="py-2 px-2 font-medium text-gray-400 border-l border-gray-700/40">履歴</th>
                  </tr>
                </thead>
                <tbody>
                  {growthPlayers.map((player, i) => {
                    const isPitcher = player.position === 'pitcher';
                    const hist = player.growthHistory || [];
                    const keyStats = isPitcher ? GROWTH_STATS_PITCHER : GROWTH_STATS_FIELDER;
                    const POSITION_NAMES_LOCAL = { pitcher: '投', catcher: '捕', first: '一', second: '二', third: '三', short: '遊', left: '左', center: '中', right: '右' };
                    return (
                      <tr key={player.id || i} className="border-b border-gray-700/30 hover:bg-gray-700/30 transition">
                        <td className="py-1.5 px-3 font-bold text-white">{player.name}</td>
                        <td className="py-1.5 px-2 text-gray-300">{POSITION_NAMES_LOCAL[player.position] || player.position}</td>
                        <td className="py-1.5 px-2 text-gray-400 text-center">{player.age}</td>
                        {/* 野手能力 */}
                        <td className="py-1.5 px-2 text-blue-300">{player.batting?.meet || 0}</td>
                        <td className="py-1.5 px-2 text-red-300">{player.batting?.power || 0}</td>
                        <td className="py-1.5 px-2 text-green-300">{player.physical?.speed || 0}</td>
                        <td className="py-1.5 px-2 text-purple-300">{player.fielding?.defense || 0}</td>
                        {/* 投手能力 */}
                        <td className="py-1.5 px-2 text-red-300 border-l border-gray-700/30">{player.pitching?.velocity || 0}</td>
                        <td className="py-1.5 px-2 text-blue-300">{player.pitching?.control || 0}</td>
                        <td className="py-1.5 px-2 text-green-300">{player.pitching?.stamina || 0}</td>
                        {/* スパークライン */}
                        <td className="py-1.5 px-2 border-l border-gray-700/30">
                          {hist.length >= 2 ? (
                            <div className="flex flex-col gap-0.5">
                              {keyStats.map(s => (
                                <div key={s.key} className="flex items-center gap-1">
                                  <span className="text-xs text-gray-400 w-6">{s.label.slice(0,2)}</span>
                                  <Sparkline history={hist} statKey={s.key} color={s.color} />
                                </div>
                              ))}
                            </div>
                          ) : (
                            <span className="text-gray-400 text-xs">2年目以降</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {statsTab !== 'growth' && statsType === 'batting' && (
        <div className="bg-surface-2 rounded-lg p-3">
          <h2 className="text-sm font-bold mb-2 text-white">
            {statsTab === 'season' ? 'シーズン' : '通算'}野手成績
            <span className="text-gray-400 font-normal ml-2 text-xs tabular-nums">
              {scopeLabel} / 該当{battingRanked.length}人中 {battingStats.length < battingRanked.length ? `上位${battingStats.length}人` : '全員'}
            </span>
          </h2>
          <div className={TABLE_BOX}>
            <table className="tabular-nums w-full text-white text-xs">
              <thead>
                <tr className="border-b border-gray-700">
                  <th className={`${HEAD_CELL} py-1.5 px-1.5 text-left text-xs text-gray-300`}>#</th>
                  <th className={`${HEAD_CELL} py-1.5 px-1.5 text-left text-xs text-gray-300`}>選手</th>
                  <th className={`${HEAD_CELL} py-1.5 px-1.5 text-left text-xs text-gray-300`}>チーム</th>
                  <SortableHeader label="試" sortKey="games" currentKey={battingSortKey} currentDir={battingSortDir} onClick={handleBattingSort} />
                  {/* ⚠ 「打席」に打数を出していた。規定打席は打席（打数＋四球＋死球）で数えるので、
                      打席と打数を別の列にして、規定に届いたかを表から読めるようにする */}
                  <SortableHeader label="打席" sortKey="pa" currentKey={battingSortKey} currentDir={battingSortDir} onClick={handleBattingSort} />
                  <SortableHeader label="打数" sortKey="atBats" currentKey={battingSortKey} currentDir={battingSortDir} onClick={handleBattingSort} />
                  <SortableHeader label="安打" sortKey="hits" currentKey={battingSortKey} currentDir={battingSortDir} onClick={handleBattingSort} />
                  <SortableHeader label="HR" sortKey="homeruns" currentKey={battingSortKey} currentDir={battingSortDir} onClick={handleBattingSort} />
                  <SortableHeader label="打点" sortKey="rbis" currentKey={battingSortKey} currentDir={battingSortDir} onClick={handleBattingSort} />
                  <SortableHeader label="盗塁" sortKey="stolenBases" currentKey={battingSortKey} currentDir={battingSortDir} onClick={handleBattingSort} />
                  <SortableHeader label="四球" sortKey="walks" currentKey={battingSortKey} currentDir={battingSortDir} onClick={handleBattingSort} />
                  <SortableHeader label="三振" sortKey="strikeouts" currentKey={battingSortKey} currentDir={battingSortDir} onClick={handleBattingSort} />
                  <SortableHeader label="打率" sortKey="avg" currentKey={battingSortKey} currentDir={battingSortDir} onClick={handleBattingSort} />
                  <SortableHeader label="出塁" sortKey="obp" currentKey={battingSortKey} currentDir={battingSortDir} onClick={handleBattingSort} />
                  <SortableHeader label="OPS" sortKey="ops" currentKey={battingSortKey} currentDir={battingSortDir} onClick={handleBattingSort} />
                  <SortableHeader label="守備率" sortKey="fieldingPct" currentKey={battingSortKey} currentDir={battingSortDir} onClick={handleBattingSort} />
                  <SortableHeader label="E" sortKey="errors" currentKey={battingSortKey} currentDir={battingSortDir} onClick={handleBattingSort} />
                </tr>
              </thead>
              <tbody>
                {battingStats.map((player, index) => {
                  const draftCheck = statsTab === 'career' ? checkNPBDraftEligibility(player) : { isDraftEligible: false, reasons: [] };
                  return (
                    <tr key={player.id + player.teamName} className={`border-b border-gray-700/50 hover:bg-gray-700/30 ${player.teamKey === userTeamName ? 'bg-[var(--accent-soft)]' : ''}`}>
                      <td className="py-1.5 px-1.5 text-gray-400">{index + 1}</td>
                      <td className="py-1.5 px-1.5 font-bold">
                        {player.name}
                        {draftCheck.isDraftEligible && (
                          <span className="ml-1 text-xs bg-purple-600 text-white px-1.5 rounded" title={draftCheck.reasons.join(', ')}>NPB</span>
                        )}
                      </td>
                      <td className="py-1.5 px-1.5 text-gray-300">{player.teamName}{player.departed && <span className="ml-1 text-xs text-gray-400">（退団）</span>}</td>
                      <td className="py-1.5 px-1.5 text-right text-gray-300">{player.stats.games}</td>
                      <td className="py-1.5 px-1.5 text-right text-gray-300">{player.pa}</td>
                      <td className="py-1.5 px-1.5 text-right text-gray-300">{player.stats.atBats}</td>
                      <td className="py-1.5 px-1.5 text-right">{player.stats.hits}</td>
                      <td className="py-1.5 px-1.5 text-right">{player.stats.homeruns}</td>
                      <td className="py-1.5 px-1.5 text-right">{player.stats.rbis}</td>
                      <td className="py-1.5 px-1.5 text-right">{player.stats.stolenBases || 0}</td>
                      <td className="py-1.5 px-1.5 text-right text-gray-300">{player.stats.walks}</td>
                      <td className="py-1.5 px-1.5 text-right text-gray-300">{player.stats.strikeouts}</td>
                      <td className="py-1.5 px-1.5 text-right font-bold text-yellow-400">{player.avg.toFixed(3)}</td>
                      <td className="py-1.5 px-1.5 text-right text-gray-300">{player.obp.toFixed(3)}</td>
                      <td className="py-1.5 px-1.5 text-right font-bold text-cyan-400">{player.ops.toFixed(3)}</td>
                      <td className="py-1.5 px-1.5 text-right text-gray-300">{(player.stats.fieldingChances || 0) > 0 ? player.fieldingPct.toFixed(3) : '-'}</td>
                      <td className="py-1.5 px-1.5 text-right text-gray-300">{player.stats.errors || 0}</td>
                    </tr>
                  );
                })}
                {battingStats.length === 0 && (
                  <tr>
                    <td colSpan="16" className="py-6 text-center text-gray-400 text-sm">
                      まだ野手成績がありません。試合を進行してください。
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <MoreRows total={battingRanked.length} shown={rowLimit} setShown={setRowLimit} />
        </div>
      )}

      {statsTab !== 'growth' && statsType === 'pitching' && (
        <div className="bg-surface-2 rounded-lg p-3">
          <h2 className="text-sm font-bold mb-2 text-white">
            {statsTab === 'season' ? 'シーズン' : '通算'}投手成績
            <span className="text-gray-400 font-normal ml-2 text-xs tabular-nums">
              {scopeLabel} / 該当{pitchingRanked.length}人中 {pitchingStats.length < pitchingRanked.length ? `上位${pitchingStats.length}人` : '全員'}
            </span>
          </h2>
          <div className={TABLE_BOX}>
            <table className="tabular-nums w-full text-white text-xs">
              <thead>
                <tr className="border-b border-gray-700">
                  <th className={`${HEAD_CELL} py-1.5 px-1.5 text-left text-xs text-gray-300`}>#</th>
                  <th className={`${HEAD_CELL} py-1.5 px-1.5 text-left text-xs text-gray-300`}>選手</th>
                  <th className={`${HEAD_CELL} py-1.5 px-1.5 text-left text-xs text-gray-300`}>チーム</th>
                  <SortableHeader label="試" sortKey="games" currentKey={pitchingSortKey} currentDir={pitchingSortDir} onClick={handlePitchingSort} />
                  <SortableHeader label="勝" sortKey="wins" currentKey={pitchingSortKey} currentDir={pitchingSortDir} onClick={handlePitchingSort} />
                  <SortableHeader label="敗" sortKey="losses" currentKey={pitchingSortKey} currentDir={pitchingSortDir} onClick={handlePitchingSort} />
                  <SortableHeader label="H" sortKey="holds" currentKey={pitchingSortKey} currentDir={pitchingSortDir} onClick={handlePitchingSort} />
                  <SortableHeader label="S" sortKey="saves" currentKey={pitchingSortKey} currentDir={pitchingSortDir} onClick={handlePitchingSort} />
                  <SortableHeader label="回" sortKey="inningsPitched" currentKey={pitchingSortKey} currentDir={pitchingSortDir} onClick={handlePitchingSort} />
                  <SortableHeader label="失点" sortKey="runsAllowed" currentKey={pitchingSortKey} currentDir={pitchingSortDir} onClick={handlePitchingSort} />
                  <SortableHeader label="K" sortKey="strikeouts" currentKey={pitchingSortKey} currentDir={pitchingSortDir} onClick={handlePitchingSort} />
                  <SortableHeader label="BB" sortKey="walks" currentKey={pitchingSortKey} currentDir={pitchingSortDir} onClick={handlePitchingSort} />
                  <SortableHeader label="防御率" sortKey="era" currentKey={pitchingSortKey} currentDir={pitchingSortDir} onClick={handlePitchingSort} />
                  <SortableHeader label="WHIP" sortKey="whip" currentKey={pitchingSortKey} currentDir={pitchingSortDir} onClick={handlePitchingSort} />
                  <SortableHeader label="K/BB" sortKey="kbb" currentKey={pitchingSortKey} currentDir={pitchingSortDir} onClick={handlePitchingSort} />
                  <SortableHeader label="QS" sortKey="qualityStarts" currentKey={pitchingSortKey} currentDir={pitchingSortDir} onClick={handlePitchingSort} />
                  <SortableHeader label="HQS" sortKey="highQualityStarts" currentKey={pitchingSortKey} currentDir={pitchingSortDir} onClick={handlePitchingSort} />
                </tr>
              </thead>
              <tbody>
                {pitchingStats.map((player, index) => {
                  const draftCheck = statsTab === 'career' ? checkNPBDraftEligibility(player) : { isDraftEligible: false, reasons: [] };
                  return (
                    <tr key={player.id + player.teamName} className={`border-b border-gray-700/50 hover:bg-gray-700/30 ${player.teamKey === userTeamName ? 'bg-[var(--accent-soft)]' : ''}`}>
                      <td className="py-1.5 px-1.5 text-gray-400">{index + 1}</td>
                      <td className="py-1.5 px-1.5 font-bold">
                        {player.name}
                        {draftCheck.isDraftEligible && (
                          <span className="ml-1 text-xs bg-purple-600 text-white px-1.5 rounded" title={draftCheck.reasons.join(', ')}>NPB</span>
                        )}
                      </td>
                      <td className="py-1.5 px-1.5 text-gray-300">{player.teamName}{player.departed && <span className="ml-1 text-xs text-gray-400">（退団）</span>}</td>
                      <td className="py-1.5 px-1.5 text-right text-gray-300">{player.stats.games}</td>
                      <td className="py-1.5 px-1.5 text-right">{player.stats.wins}</td>
                      <td className="py-1.5 px-1.5 text-right">{player.stats.losses}</td>
                      <td className="py-1.5 px-1.5 text-right text-gray-300">{player.stats.holds || 0}</td>
                      <td className="py-1.5 px-1.5 text-right text-gray-300">{player.stats.saves || 0}</td>
                      <td className="py-1.5 px-1.5 text-right">{player.ip}</td>
                      <td className="py-1.5 px-1.5 text-right text-gray-300">{player.stats.runsAllowed}</td>
                      <td className="py-1.5 px-1.5 text-right">{player.stats.strikeouts}</td>
                      <td className="py-1.5 px-1.5 text-right text-gray-300">{player.stats.walks}</td>
                      <td className="py-1.5 px-1.5 text-right font-bold text-yellow-400">{player.era.toFixed(2)}</td>
                      <td className="py-1.5 px-1.5 text-right text-cyan-400">{player.whip.toFixed(2)}</td>
                      <td className="py-1.5 px-1.5 text-right">{player.kbb >= 99 ? '-' : player.kbb.toFixed(2)}</td>
                      <td className="py-1.5 px-1.5 text-right text-gray-300">{player.stats.qualityStarts || 0}</td>
                      <td className="py-1.5 px-1.5 text-right text-gray-300">{player.stats.highQualityStarts || 0}</td>
                    </tr>
                  );
                })}
                {pitchingStats.length === 0 && (
                  <tr>
                    <td colSpan="17" className="py-6 text-center text-gray-400 text-sm">
                      まだ投手成績がありません。試合を進行してください。
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <MoreRows total={pitchingRanked.length} shown={rowLimit} setShown={setRowLimit} />
        </div>
      )}
    </ScreenShell>
  );
};

export default PlayerStatsScreen;
