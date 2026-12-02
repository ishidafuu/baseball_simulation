import { getAIReleaseCandidates } from '../game/contractRules.js';
import React, { useState, useMemo, useRef } from 'react';
import { departedEntry } from '../season/departedStats.js';
import { TEAMS_DATA } from '../teams-data.js';
import { addToReleasedPool } from '../state/pools.js';
import { POSITION_NAMES, getAbilityColor, getAbilityRank, getRankColor, getPositionSortIndex } from '../utils/constants.js';
import { finalizePlayerSeason, getPitchTypeName } from '../season/yearProgressionSystem.js';
import { AbilityValue } from './AbilityValue.jsx';
import { AbilityLegend } from './GameUIComponents.jsx';
import ConfirmBar from './ConfirmBar.jsx';
import { naturalGrowthOf, naturalGrowthText, naturalGrowthColor, naturalGrowthTitle } from '../utils/naturalGrowth.js';
import { formatEra } from '../utils/pitchingRates.js';

// AI自動解雇のロスター調整パラメータ
// 野手/投手の総合力（スカウト画面と同じ算出式）
const fielderOverall = (p) =>
  Math.round(((p.batting?.meet||0) + (p.batting?.power||0) + (p.physical?.speed||0) + (p.physical?.arm||0) + (p.fielding?.defense||0)) / 5);
const pitcherOverall = (p) =>
  Math.round((((p.pitching?.velocity||130) - 115) * 2.5 + (p.pitching?.control || 50) + ((p.pitching?.stamina || 100) / 2)) / 3);

const ContractScreen = ({ seasonData, allTeams, onComplete }) => {
  const userTeamName = Object.keys(TEAMS_DATA || {})[0] || 'チームA';
  // ⚠ **自リーグのチームだけを対象にすること**。
  // 以前は `Object.keys(TEAMS_DATA)` を回しており、独立26 + 社会人300 + 大学234 =
  // **560チーム全部**から毎年戦力外を出していた（1年目の実測で3090人）。
  // それらは年度替わりの `releaseCPUCorporatePlayers`（社会人・独立）と
  // `processUniversityTeamGraduation`（大学は卒業のみ）が既に担当しているので、
  // ここで触ると二重処理になる。とくに**大学は戦力外という概念自体が無い**のに
  // 1〜3年生が毎年3人ずつ消えていた（4年かけて育てる前提が崩れる）。
  const teamNames = useMemo(() => {
    const league = seasonData?.settings?.teamNames;
    const scoped = Array.isArray(league) && league.length > 0
      ? league.filter(n => TEAMS_DATA?.[n])
      : [];
    // 自チームは必ず含める（設定が壊れているセーブでも画面が空にならないように）
    return scoped.includes(userTeamName) ? scoped : [userTeamName, ...scoped];
  }, [seasonData, userTeamName]);
  const [releasedPlayers, setReleasedPlayers] = useState(() => {
    const aiReleases = {};
    teamNames.forEach(teamName => {
      if (teamName === userTeamName) return;
      const team = TEAMS_DATA[teamName];
      if (!team?.players) return;
      const candidates = getAIReleaseCandidates(team.players);
      if (candidates.length > 0) aiReleases[teamName] = candidates;
    });
    return aiReleases;
  });
  const [confirmed, setConfirmed] = useState(false);
  // 確定で名簿から外した選手の、その年の成績の写し（次へ進むときに seasonData へ渡す）
  const departedRef = useRef([]);
  const [sortKey, setSortKey] = useState(null);
  const [sortAsc, setSortAsc] = useState(false);
  // 確定の前の帯（'release' = 選んだとおりに確定 / 'keep' = 解雇せずに確定 / null = 出さない）。
  // ⚠ 以前は解雇が0人のときと「解雇せずに確定」は1回押すだけで確定し、取り消せなかった
  //    （解雇を選ぶ前に押すと、その年は誰も解雇できない）。どちらも帯で決める形に揃える
  const [review, setReview] = useState(null);

  const teamData = TEAMS_DATA[userTeamName];
  const players = teamData?.players || [];
  const userReleased = releasedPlayers[userTeamName] || [];

  // ソート用の値を取得
  const getSortValue = (player, key) => {
    const isPitcher = player.position === 'pitcher';
    switch (key) {
      case 'name': return player.name;
      case 'age': return player.age || 0;
      case 'growth': return naturalGrowthOf(player, teamData) ?? -99;
      case 'position': return getPositionSortIndex(player.position);
      case 'meet': return player.batting?.meet || 0;
      case 'power': return player.batting?.power || 0;
      case 'speed': return player.physical?.speed || 0;
      case 'arm': return player.physical?.arm || 0;
      case 'defense': return player.fielding?.defense || 0;
      case 'eye': return player.batting?.eye || 0;
      case 'steal': return player.batting?.steal || 0;
      case 'velocity': return player.pitching?.velocity || 0;
      case 'control': return player.pitching?.control || 0;
      case 'stamina': return player.pitching?.stamina || 0;
      case 'spinRate': return player.pitching?.spinRate ?? 0;
      case 'fielderOverall': return fielderOverall(player);
      case 'pitcherOverall': return pitcherOverall(player);
      case 'games': return isPitcher ? (player.seasonStats?.pitching?.games || 0) : (player.seasonStats?.batting?.games || 0);
      case 'overall':
        if (isPitcher) {
          return ((player.pitching?.velocity || 130) - 115) * 2.5 + (player.pitching?.control || 50) + ((player.pitching?.stamina || 100) / 2);
        }
        return ((player.batting?.meet||0) + (player.batting?.power||0) + (player.physical?.speed||0) + (player.physical?.arm||0) + (player.fielding?.defense||0)) / 5;
      default: return 0;
    }
  };

  const handleSort = (key) => {
    if (sortKey === key) {
      setSortAsc(!sortAsc);
    } else {
      setSortKey(key);
      setSortAsc(false);
    }
  };

  const sortedPlayers = useMemo(() => {
    if (!sortKey) return players;
    // 値は1人1回だけ求める（自然成長は成長の式を回すので、比べるたびに求めると重い）
    const values = new Map(players.map(p => [p, getSortValue(p, sortKey)]));
    return [...players].sort((a, b) => {
      const va = values.get(a);
      const vb = values.get(b);
      if (typeof va === 'string') return sortAsc ? va.localeCompare(vb) : vb.localeCompare(va);
      return sortAsc ? va - vb : vb - va;
    });
  }, [players, sortKey, sortAsc]);

  const SORT_TOOLTIPS = {
    'ミ': 'ミート', 'パ': 'パワー', '走': '走力', '肩': '肩力', '守': '守備力',
    '眼': '選球眼', '盗': '盗塁', '速': '球速', '制': '制球', 'ス': 'スタミナ',
    '回': '球の回転数', '野': '野手総合力', '投': '投手総合力',
    '試': '試合数', '成績': '今季成績', '齢': '年齢', '成長': '自然成長（能力1つあたり/年）',
  };
  // ツールチップは native title で（Tooltipで<th>をラップすると列がズレるため）
  const SortHeader = ({ label, sortKeyVal, className = '' }) => (
    <th
      title={SORT_TOOLTIPS[label]}
      className={`py-1 px-1 cursor-pointer hover:text-white hover:bg-gray-600 transition select-none ${sortKey === sortKeyVal ? 'bg-gray-600 text-white' : ''} ${className}`}
      onClick={(e) => { e.stopPropagation(); handleSort(sortKeyVal); }}
    >
      {label}{sortKey === sortKeyVal ? (sortAsc ? '↑' : '↓') : ''}
    </th>
  );

  const toggleRelease = (playerId) => {
    const current = releasedPlayers[userTeamName] || [];
    if (current.includes(playerId)) {
      setReleasedPlayers({ ...releasedPlayers, [userTeamName]: current.filter(id => id !== playerId) });
    } else {
      setReleasedPlayers({ ...releasedPlayers, [userTeamName]: [...current, playerId] });
    }
  };

  // ⚠ **解雇する一覧は引数で受け取る**。「解雇せずに確定」は自チームの印を消してから
  //    確定するが、`setReleasedPlayers` は次の描画まで反映されないので、state を
  //    読むと消す前の印のまま解雇していた（2人に印を付けて押すと2人とも解雇され、
  //    画面には「自チーム: 0人」と出ていた）。
  const handleConfirm = (releases = releasedPlayers) => {
    const currentYear = seasonData?.year || 1;
    // 全チームの解雇を実行
    Object.entries(releases).forEach(([teamName, playerIds]) => {
      const td = TEAMS_DATA[teamName];
      if (td && playerIds.length > 0) {
        // 解雇される選手を解雇プールに追加（若年〜中堅のみ再トライアウト可能）
        const releasedPlayerObjs = td.players.filter(p => playerIds.includes(p.id));
        // ⚠ 名簿から外す前に、その年の成績を写しておく（選手成績の画面が年度末まで出す。
        //    `departedStats.js`）。引退扱いでプールに入らない人も写す
        departedRef.current.push(...releasedPlayerObjs.map(p => departedEntry(p, teamName, td.name)));
        releasedPlayerObjs.forEach(p => {
          const age = p.age || 20;
          // 33歳以上は引退扱い（プールに入れない）
          if (age >= 33) return;
          // シーズン成績を通算に加算してからディープコピー保存
          // （この段階ではまだ resetSeasonStats 未実行のため、自前で終了処理する）
          const finalized = finalizePlayerSeason(p, currentYear);
          const snapshot = JSON.parse(JSON.stringify(finalized));
          snapshot.isStarter = false;
          snapshot.battingOrder = 0;
          snapshot.releasedYear = currentYear;
          snapshot.previousTeam = teamName;
          snapshot.attemptsInPool = 0;
          // 解雇後は試合出場しないため、シーズン終了処理を再適用されないようにマーク
          snapshot.seasonFinalizedYear = currentYear;
          addToReleasedPool(snapshot);
        });
        td.players = td.players.filter(p => !playerIds.includes(p.id));
      }
    });
    setConfirmed(true);
  };


  const totalReleased = Object.values(releasedPlayers).reduce((sum, arr) => sum + arr.length, 0);
  const aiReleasedCount = Object.entries(releasedPlayers)
    .filter(([name]) => name !== userTeamName)
    .reduce((sum, [, arr]) => sum + arr.length, 0);

  return (
    <div className="p-4">
      {/* ⚠ 見出しは地色（明るい紙）の上なので text-ink。**表と凡例はカードに載せること**。
          以前は表がそのまま地色の上にあり、白や薄い灰色の文字・ランク色がほとんど読めなかった */}
      <h1 className="text-xl font-bold text-ink mb-1">契約更改 - {seasonData?.year || 1}年目</h1>
      <p className="text-ink-sub text-xs mb-3">自チームの選手を解雇できます。行を押すと解雇/契約が切り替わります。</p>

      {!confirmed ? (
        <>
          <div className="bg-surface-2 rounded-xl border border-gray-700/50 p-3 mb-3">
          <div className="flex items-center flex-wrap gap-x-3 gap-y-1 mb-2">
            <span className="text-white font-bold">{userTeamName}</span>
            <span className="text-gray-300 text-sm">
              現在 {players.length}人 / 解雇予定 {userReleased.length}人 → 残り {players.length - userReleased.length}人
            </span>
            <AbilityLegend className="ml-auto" />
          </div>
          {aiReleasedCount > 0 && (
            <p className="text-yellow-400 text-xs mb-2">ほかのチームは{aiReleasedCount}人の選手を解雇します。</p>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="bg-surface-2">
                <tr className="border-b border-gray-600 text-xs text-gray-300">
                  <th className="py-1 px-1">状態</th>
                  <SortHeader label="名前" sortKeyVal="name" />
                  <SortHeader label="齢" sortKeyVal="age" />
                  <SortHeader label="成長" sortKeyVal="growth" className="text-center" />
                  <SortHeader label="位" sortKeyVal="position" />
                  <th className="py-1 px-1 text-center" title="投球/打席の左右">投打</th>
                  <SortHeader label="ミ" sortKeyVal="meet" className="text-center" />
                  <SortHeader label="パ" sortKeyVal="power" className="text-center" />
                  <SortHeader label="走" sortKeyVal="speed" className="text-center" />
                  <SortHeader label="肩" sortKeyVal="arm" className="text-center" />
                  <SortHeader label="守" sortKeyVal="defense" className="text-center" />
                  <SortHeader label="眼" sortKeyVal="eye" className="text-center" />
                  <SortHeader label="盗" sortKeyVal="steal" className="text-center" />
                  <SortHeader label="速" sortKeyVal="velocity" className="text-center" />
                  <SortHeader label="制" sortKeyVal="control" className="text-center" />
                  <SortHeader label="ス" sortKeyVal="stamina" className="text-center" />
                  <SortHeader label="回" sortKeyVal="spinRate" className="text-center" />
                  <th className="py-1 px-1 text-center" title="習得変化球">変化球</th>
                  <SortHeader label="野" sortKeyVal="fielderOverall" className="text-center" />
                  <SortHeader label="投" sortKeyVal="pitcherOverall" className="text-center" />
                  <SortHeader label="試" sortKeyVal="games" className="text-center" />
                  <SortHeader label="成績" sortKeyVal="overall" className="text-center" />
                </tr>
              </thead>
              <tbody>
                {sortedPlayers.map(player => {
                  const isPitcher = player.position === 'pitcher';
                  const isReleased = userReleased.includes(player.id);
                  const batting = player.seasonStats?.batting || {};
                  const pitching = player.seasonStats?.pitching || {};
                  // ⚠ 野手登録で投げた選手（二刀流）は投手成績も出す。以前は位置だけで
                  //    打撃か投手かを決めていたので、投手としてだけ出た二刀流の選手は
                  //    打撃の「-」しか見えなかった
                  const pitchedAsFielder = !isPitcher && ((pitching.inningsPitched || 0) > 0 || (pitching.games || 0) > 0);
                  const showPitching = isPitcher || pitchedAsFielder || !!player.isTwoWay;
                  const games = isPitcher ? (pitching.games || 0)
                    : pitchedAsFielder ? Math.max(batting.games || 0, pitching.games || 0)
                    : (batting.games || 0);
                  const avg = batting.atBats > 0 ? (batting.hits / batting.atBats).toFixed(3) : '-';
                  // ⚠ 防御率は**ほかの画面と同じ式**（`自責点 × 27 ÷ アウト数`）で出す。
                  //    ここだけ `自責点 ÷ (アウト数÷3) × 9` という別の順で計算していて、
                  //    数としては同じでも**割る順が違うぶん丸めがずれ**、.xx5 の境目に乗った投手で
                  //    キャンプの「前年成績」と 0.01 食い違っていた
                  //    （`check:ui:yearend` の独立リーグで 3.82 対 3.83 で落ちた。2026-11-26）。
                  const era = formatEra(pitching);
                  const pitchStr = `${pitching.wins || 0}勝${pitching.losses || 0}敗 ERA${era}`;
                  const batStr = `${avg} ${batting.homeruns || 0}HR ${batting.rbis || 0}打点`;
                  const statsStr = isPitcher ? pitchStr
                    : pitchedAsFielder ? ((batting.atBats || 0) > 0 ? `${batStr} / ${pitchStr}` : pitchStr)
                    : batStr;

                  return (
                    <tr
                      key={player.id}
                      className={`border-b border-gray-700/50 cursor-pointer transition ${isReleased ? 'bg-red-900/30 opacity-60' : 'hover:bg-gray-700/50'}`}
                      onClick={() => toggleRelease(player.id)}
                    >
                      <td className="py-1 px-1">
                        {isReleased
                          ? <span className="text-red-400 font-bold text-xs">解雇</span>
                          : <span className="text-green-400 text-xs">契約</span>
                        }
                      </td>
                      <td className="py-1 px-1 text-sm text-white font-bold">{player.name}</td>
                      <td className="py-1 px-1 text-xs text-gray-300 text-center">{player.age || '?'}</td>
                      <td className="py-1 px-1 text-xs text-center">
                        {(() => {
                          // ⚠ 出すのは**来季の自然成長**（`src/utils/naturalGrowth.js`）。
                          //    素の成長係数は年齢が入らず、30代でも 1.0 以上と出ていた
                          const v = naturalGrowthOf(player, teamData);
                          return (
                            <span className={naturalGrowthColor(v)} title={naturalGrowthTitle(player, teamData)}>
                              {naturalGrowthText(v)}
                            </span>
                          );
                        })()}
                      </td>
                      <td className="py-1 px-1 text-xs text-gray-300 text-center">{POSITION_NAMES[player.position] || player.position}</td>
                      <td className="py-1 px-1 text-xs text-center text-gray-300 whitespace-nowrap">
                        {player.physical?.throws === 'left' ? '左投' : '右投'}{player.batting?.bats === 'left' ? '左打' : player.batting?.bats === 'switch' ? '両打' : '右打'}
                      </td>
                      <td className={`py-1 px-1 text-xs text-center ${getAbilityColor(player.batting?.meet || 0)}`}>{player.batting?.meet || 0}</td>
                      <td className={`py-1 px-1 text-xs text-center ${getAbilityColor(player.batting?.power || 0)}`}>{player.batting?.power || 0}</td>
                      <td className={`py-1 px-1 text-xs text-center ${getAbilityColor(player.physical?.speed || 0)}`}>{player.physical?.speed || 0}</td>
                      <td className={`py-1 px-1 text-xs text-center ${getAbilityColor(player.physical?.arm || 0)}`}>{player.physical?.arm || 0}</td>
                      <td className={`py-1 px-1 text-xs text-center ${getAbilityColor(player.fielding?.defense || 0)}`}>{player.fielding?.defense || 0}</td>
                      <td className={`py-1 px-1 text-xs text-center ${getAbilityColor(player.batting?.eye || 0)}`}>{player.batting?.eye || 0}</td>
                      <td className={`py-1 px-1 text-xs text-center ${getAbilityColor(player.batting?.steal || 0)}`}>{player.batting?.steal || 0}</td>
                      <td className="py-1 px-1 text-xs text-center"><AbilityValue value={player.pitching?.velocity || 0} isVel /></td>
                      <td className={`py-1 px-1 text-xs text-center ${getAbilityColor(player.pitching?.control || 0)}`}>{player.pitching?.control || 0}</td>
                      <td className="py-1 px-1 text-xs text-center"><AbilityValue value={player.pitching?.stamina || 0} isSta /></td>
                      <td className={`py-1 px-1 text-xs text-center ${getAbilityColor(player.pitching?.spinRate ?? 0)}`}>{showPitching ? (player.pitching?.spinRate ?? '-') : '-'}</td>
                      <td className="py-1 px-1 text-xs text-center whitespace-nowrap">
                        {(() => {
                          if (!showPitching) return <span className="text-gray-400">-</span>;
                          const arsenal = (player.pitching?.arsenal || []).filter(a => a.type !== 'straight');
                          if (arsenal.length === 0) return <span className="text-gray-400">-</span>;
                          return arsenal.map((a, i) => (
                            <span key={i} className={getAbilityColor(a.level || 0)}>{i > 0 ? '/' : ''}{getPitchTypeName(a.type)}{a.level || 0}</span>
                          ));
                        })()}
                      </td>
                      <td className={`py-1 px-1 text-xs text-center font-bold ${getRankColor(getAbilityRank(fielderOverall(player)))}`}>{isPitcher ? '-' : fielderOverall(player)}</td>
                      <td className={`py-1 px-1 text-xs text-center font-bold ${getRankColor(getAbilityRank(pitcherOverall(player)))}`}>{showPitching ? pitcherOverall(player) : '-'}</td>
                      <td className="py-1 px-1 text-xs text-center text-gray-300">{games}</td>
                      <td className="py-1 px-1 text-xs text-gray-300 whitespace-nowrap">{statsStr}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </div>

          <div className="flex gap-3">
            <button
              onClick={() => setReview('release')}
              className="btn-primary px-5 py-1.5 rounded text-sm"
            >
              契約更改を確定する
            </button>
            <button
              onClick={() => setReview('keep')}
              className="btn-secondary px-4 py-1.5 rounded text-sm"
            >
              解雇せずに確定
            </button>
          </div>

          {review === 'release' && userReleased.length > 0 && (
            <ConfirmBar
              title={`${userReleased.length}人を解雇して、契約更改を確定しますか？`}
              detail={`残る選手 ${players.length - userReleased.length}人`}
              note="確定すると取り消せません。33歳以上の選手は引退し、33歳未満は自由契約になります。"
              confirmLabel="解雇して確定する"
              confirmClass="btn-danger"
              onConfirm={() => { setReview(null); handleConfirm(releasedPlayers); }}
              onCancel={() => setReview(null)}
            >
              <div className="flex flex-wrap gap-x-3 gap-y-1">
                {players.filter(p => userReleased.includes(p.id)).map(p => (
                  <span key={p.id} className="whitespace-nowrap">
                    <span className="text-white font-bold">{p.name}</span>
                    <span className="ml-1">{POSITION_NAMES[p.position]}・{p.age}歳・{(p.age || 20) >= 33 ? '引退' : '自由契約'}</span>
                  </span>
                ))}
              </div>
            </ConfirmBar>
          )}
          {(review === 'keep' || (review === 'release' && userReleased.length === 0)) && (
            <ConfirmBar
              title="解雇せずに、契約更改を確定しますか？"
              detail={review === 'keep' && userReleased.length > 0
                ? `解雇に選んだ${userReleased.length}人も含めて、全員（${players.length}人）と契約します`
                : `全員（${players.length}人）と契約します`}
              note="確定すると取り消せません。今年はもう解雇できません。"
              confirmLabel="確定する"
              confirmClass="btn-warn"
              onConfirm={() => {
                setReview(null);
                const withoutUser = { ...releasedPlayers, [userTeamName]: [] };
                setReleasedPlayers(withoutUser);
                handleConfirm(withoutUser);
              }}
              onCancel={() => setReview(null)}
            />
          )}
        </>
      ) : (
        <div className="text-center py-10 bg-surface-2 rounded-xl border border-gray-700/50 max-w-3xl mx-auto">
          <p className="text-xl text-green-400 font-bold mb-4">契約更改が完了しました</p>
          {totalReleased > 0 && (
            <p className="text-gray-300 mb-4">{totalReleased}人の選手を解雇しました。（ほかのチーム {aiReleasedCount}人・自チーム {userReleased.length}人）</p>
          )}
          <p className="text-gray-300 mb-6">次はトライアウトで新選手を獲得できます。</p>
          <button
            onClick={() => { if (onComplete) onComplete(departedRef.current); }}
            className="btn-primary px-8 py-3 rounded-lg text-lg"
          >
            トライアウトへ進む
          </button>
        </div>
      )}
    </div>
  );
};

export default ContractScreen;
