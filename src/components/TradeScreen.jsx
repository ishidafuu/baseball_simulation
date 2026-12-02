import React, { useState, useMemo, useEffect, useRef } from 'react';
import { TEAMS_DATA } from '../teams-data.js';
import { addToRoster } from '../state/roster.js';
import { POSITION_NAMES, POSITION_ORDER, getAbilityRank, getRankColor } from '../utils/constants.js';
import { cleanupPlayerReferences, draftAbilityScore } from '../season/yearProgressionSystem.js';
import { deviationValue } from '../game/playerValue.js';
import { INDEPENDENT_LEAGUES } from '../corporate/independentLeagueData.js';
import { WORLD_DATA } from '../corporate/worldData.js';
import { reservePlayerIds } from '../state/playerIds.js';
import ConfirmBar from './ConfirmBar.jsx';
import { formatEra } from '../utils/pitchingRates.js';

// チームが所属する独立リーグIDを返す（無ければ null）。
// マーカー(independentLeagueId/corporateData)が欠落していても、WORLD_DATAの
// 独立リーグ所属名簿から補完して判定する（年度移行等でマーカーが失われても他リーグが消えない）。
const independentLeagueOf = (name, team) => {
  if (team?.independentLeagueId) return team.independentLeagueId;
  const leagues = WORLD_DATA.independentLeagues || {};
  for (const [lid, ld] of Object.entries(leagues)) {
    if (ld?.teams?.includes(name)) return lid;
  }
  if (team?.corporateData?.type === 'independent') return '__indep__';
  return null;
};

// トレード相手にできるチーム = 独立リーグのチーム（自リーグ＋他の独立リーグ）。
// 大学・社会人（企業/クラブ）は競技区分が異なるため対象外。
const isTradeablePartner = (name, team) => {
  if (!team) return false;
  if (team.universityData || team.universityTeamId) return false;
  if (independentLeagueOf(name, team)) return true; // 独立リーグ所属は無条件でトレード可
  if (team.corporateData && team.corporateData.type !== 'independent') return false;
  return true; // マーカー未設定の自リーグ等
};

// 選手を受け入れ先チームへ移籍させる。
// 他の独立リーグとのトレードでは選手IDがリーグ間で衝突しうる（別系列で採番されるため）。
// 受け入れ先に同一IDが既に存在すると addToRoster が重複防止で弾き、相手選手だけ入らない不具合になる。
// そのため衝突時は全チーム横断の一意IDへ振り直してから追加する。
const givePlayerToTeam = (destTeam, player) => {
  if (!destTeam || !player) return false;
  if (destTeam.players?.some(p => p.id === player.id)) {
    player.id = reservePlayerIds()();
  }
  return addToRoster(destTeam, player);
};

const StatVal = ({ value, isPitcherVelocity }) => {
  const rank = getAbilityRank(value, isPitcherVelocity);
  return <span className={`font-semibold ${getRankColor(rank)}`}>{value}</span>;
};

// 選手の主要能力を「ラベル+値」の配列で返す（投手/野手で項目が変わる）。
const keyAbilities = (player) => {
  if (player.position === 'pitcher') {
    const arsenal = player.pitching?.arsenal || [];
    const best = arsenal.filter(a => a.type !== 'straight').reduce((m, a) => Math.max(m, a.level || 0), 0);
    return [
      { label: '球速', value: player.pitching?.velocity || 0, isVel: true },
      { label: '制球', value: player.pitching?.control || 0 },
      { label: 'スタ', value: player.pitching?.stamina || 0 },
      { label: '変', value: best },
    ];
  }
  return [
    { label: 'ミ', value: player.batting?.meet || 0 },
    { label: 'パ', value: player.batting?.power || 0 },
    { label: '選', value: player.batting?.eye || 0 },
    { label: '走', value: player.physical?.speed || 0 },
    { label: '守', value: player.fielding?.defense || 0 },
    { label: '肩', value: player.physical?.arm || 0 },
  ];
};

// 主要能力を横並びで色付き表示する小コンポーネント。
const AbilityLine = ({ player }) => (
  <div className="flex flex-wrap gap-x-2 gap-y-0.5 text-xs mt-2 tabular-nums">
    {keyAbilities(player).map(a => (
      <span key={a.label} className="text-gray-300">
        {a.label} <StatVal value={a.value} isPitcherVelocity={a.isVel} />
      </span>
    ))}
  </div>
);

const TradeContent = ({ userTeamName, seasonData, onBack }) => {
  const [selectedMyPlayer, setSelectedMyPlayer] = useState(null);
  const [selectedTargetTeam, setSelectedTargetTeam] = useState('');
  const [selectedTargetPlayer, setSelectedTargetPlayer] = useState(null);
  const [tradeResult, setTradeResult] = useState(null);
  const [updateTrigger, setUpdateTrigger] = useState(0);
  const [tradeTab, setTradeTab] = useState('propose');
  // 成立させる前の帯。{ type: 'propose' } 申し込む / { type: 'accept', proposal } 受ける。
  // ⚠ 以前は「トレード提案」「承諾する」を1回押すだけで、相手が受ければその場で成立し
  //    取り消せなかった（選手の入れ替えは名簿・打順まで書き換えるので戻せない）
  const [pendingTrade, setPendingTrade] = useState(null);
  // 帯は、出す選手・もらう選手・相手チーム・タブを替えたら落とす。
  // ⚠ 以前は落とさず、相手チームを替えると帯が隠れるだけで、新しい相手の選手を選ぶと
  //    「トレード提案」を押していないのに新しい相手への帯が出た（受信提案の「承諾する」も、
  //    「断る」やタブの切り替えのあと受信提案へ戻ると帯が残っていた）
  // 選び直したら前の結果の知らせも消す（別の組み合わせの結果に見える）
  const selectMyPlayer = (p) => { setPendingTrade(null); setTradeResult(null); setSelectedMyPlayer(p); };
  const selectTargetPlayer = (p) => { setPendingTrade(null); setTradeResult(null); setSelectedTargetPlayer(p); };
  const changeTargetTeam = (team) => { setPendingTrade(null); setTradeResult(null); setSelectedTargetTeam(team); setSelectedTargetPlayer(null); };
  const changeTab = (tab) => { setPendingTrade(null); setTradeTab(tab); };
  // 結果の知らせは押したボタンの近くに出して、画面の外なら見える所まで送る。
  // ⚠ 以前は画面の上（タブの下）にしか出ず、1280×720 で表の下の「申し込む」を押すと、
  //    成立したのか断られたのかが見えなかった（知らせは y=132〜178、ボタンは y=831）
  const resultRef = useRef(null);
  useEffect(() => {
    if (tradeResult) resultRef.current?.scrollIntoView({ block: 'nearest' });
  }, [tradeResult]);
  const resultNote = (where) => tradeResult?.where === where && (
    <div ref={resultRef} role="status" data-testid="trade-result"
      className={`px-4 py-3 rounded-xl text-sm font-semibold border bg-surface-2 ${
        tradeResult.success ? 'text-green-300 border-green-500/70' : 'text-red-300 border-red-500/70'
      }`}>
      {tradeResult.message}
    </div>
  );

  const myTeam = TEAMS_DATA[userTeamName];

  // 自リーグの表示名（プリセットは定義名、カスタムは設定で決めたリーグ名）
  const myLeagueLabel = INDEPENDENT_LEAGUES[seasonData?.settings?.preset]?.name
    || seasonData?.settings?.leagueName || '所属リーグ';

  // トレード相手を独立リーグ単位でグループ化（自リーグを先頭、他の独立リーグを続けて表示）
  const tradeGroups = useMemo(() => {
    const groups = new Map(); // ラベル -> [チーム名]
    Object.entries(TEAMS_DATA).forEach(([name, team]) => {
      if (name === userTeamName || !isTradeablePartner(name, team)) return;
      const lid = independentLeagueOf(name, team);
      // 自リーグ（プリセット定義が無いカスタムリーグ含む）は設定のリーグ名を使う
      const label = (lid && lid !== '__indep__' && lid !== '__custom__' && INDEPENDENT_LEAGUES[lid])
        ? INDEPENDENT_LEAGUES[lid].name
        : myLeagueLabel;
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(name);
    });
    // 自リーグを先頭に
    return [...groups.entries()].sort((a, b) => (a[0] === myLeagueLabel ? -1 : 0) - (b[0] === myLeagueLabel ? -1 : 0));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userTeamName, updateTrigger, myLeagueLabel, Object.keys(TEAMS_DATA).length]);

  // ⚠ **独自の評価式を持たないこと**。以前はここに投手／野手それぞれの式があり、
  // ドラフト評価（checkNPBDraftEligibility）とも別物だった。投打のスケールが
  // 揃っていないと等価交換にならないので、共通の物差し（playerValue.js）を使う。
  // 表示の都合で 0 未満にならないよう +100 の下駄を履かせてあるが、
  // 差し引き（等価かどうか）には影響しない。
  const getPlayerValue = (player) => {
    const age = player.age || 20;
    const ageBonus = age <= 22 ? 15 : age <= 25 ? 8 : age <= 28 ? 0 : age <= 32 ? -5 : -15;
    const { main, sub } = draftAbilityScore(player);
    // 偏差値（群ごと）× 3 なので、平均的な選手が 150。投打で直接比べられる
    return Math.round(deviationValue(player, main, sub) + ageBonus);
  };

  // ⚠ 能力値の色ではなく**トレード評価点**の色（平均150のスケール）。
  //    試合画面の getValueColor（0〜100）と混同しないこと
  const tradeValueColor = (val) => {
    if (val >= 130) return 'text-pink-400';
    if (val >= 110) return 'text-red-400';
    if (val >= 90) return 'text-orange-400';
    if (val >= 70) return 'text-yellow-400';
    return 'text-gray-300';
  };

  const canTrade = () => selectedMyPlayer && selectedTargetPlayer && selectedTargetTeam;

  // ポジション単位でチームの厚み（余剰）・薄さ（不足）を分析する。
  //  - surplus: そのポジションに控えがいて、控え1人を放出しても先発が残るポジション
  //             → Map(pos -> 放出候補の控え選手)
  //  - need   : 先発が不在、またはチーム内で相対的に弱い（中央値未満）ポジション
  //             → Map(pos -> 現先発の評価。不在は -Infinity)
  const analyzeRoster = (players) => {
    // ポジション別に価値降順で整理
    const byPos = {};
    POSITION_ORDER.forEach(pos => { byPos[pos] = []; });
    players.forEach(p => { if (byPos[p.position]) byPos[p.position].push(p); });
    POSITION_ORDER.forEach(pos => byPos[pos].sort((a, b) => getPlayerValue(b) - getPlayerValue(a)));

    // 各ポジションの先発（最良）評価
    const starterVal = {};
    POSITION_ORDER.forEach(pos => {
      starterVal[pos] = byPos[pos].length ? getPlayerValue(byPos[pos][0]) : -Infinity;
    });
    // 先発が存在するポジションの中央値（相対的な弱点判定の基準）
    const filled = POSITION_ORDER.map(p => starterVal[p]).filter(v => v > -Infinity).sort((a, b) => a - b);
    const median = filled.length ? filled[Math.floor(filled.length / 2)] : 0;

    const needs = new Map();   // pos -> 現先発評価
    const surplus = new Map(); // pos -> 放出候補（控え）
    POSITION_ORDER.forEach(pos => {
      const arr = byPos[pos];
      const isPitcher = pos === 'pitcher';
      // 不足：先発不在、または中央値を明確に下回る（野手は-5マージン）
      if (arr.length === 0 || starterVal[pos] < median - (isPitcher ? 0 : 5)) {
        needs.set(pos, starterVal[pos]);
      }
      // 余剰：控えを放出しても先発が残る（投手は枚数が要るため深さ5以上、3番手を放出）
      const minDepth = isPitcher ? 5 : 2;
      if (arr.length >= minDepth && starterVal[pos] >= median) {
        surplus.set(pos, isPitcher ? arr[2] : arr[1]);
      }
    });
    return { byPos, needs, surplus, starterVal, median };
  };

  // AI チームからのトレード提案を生成（ポジション単位の相互 win-win のみ）。
  // 「AI が厚く・ユーザーが薄いポジション」の選手を放出し、
  // 「ユーザーが厚く・AI が薄いポジション」の選手を要求する。
  // どちらの受け取り手にとっても、現先発を上回る補強になる場合だけ提案する。
  const aiProposals = useMemo(() => {
    const proposals = [];
    const myPlayers = myTeam?.players || [];
    if (!myPlayers.length) return proposals;

    const user = analyzeRoster(myPlayers);

    Object.entries(TEAMS_DATA).forEach(([teamName, team]) => {
      if (teamName === userTeamName || !team.players?.length) return;
      if (!isTradeablePartner(teamName, team)) return; // 独立リーグのチームのみ

      const ai = analyzeRoster(team.players);

      let picked = null;
      // 放出候補：AI 余剰 ∩ ユーザー不足（＝ユーザーの補強になるポジション）
      for (const [posOffer, offeredPlayer] of ai.surplus) {
        if (!user.needs.has(posOffer)) continue;
        const offeredVal = getPlayerValue(offeredPlayer);
        // ユーザーの現先発を上回らなければ補強にならない
        const userStarter = user.starterVal[posOffer];
        if (userStarter > -Infinity && offeredVal <= userStarter) continue;

        // 要求候補：ユーザー余剰 ∩ AI 不足（＝AI の補強になるポジション）
        for (const [posWant, wantedPlayer] of user.surplus) {
          if (!ai.needs.has(posWant)) continue;
          const wantedVal = getPlayerValue(wantedPlayer);
          const aiStarter = ai.starterVal[posWant];
          if (aiStarter > -Infinity && wantedVal <= aiStarter) continue; // AIの補強にならない

          // 価値差が大きすぎる提案は出さない（±30%以内）
          const ratio = offeredVal / (wantedVal || 1);
          if (ratio < 0.70 || ratio > 1.43) continue;

          picked = { posOffer, offeredPlayer, offeredVal, posWant, wantedPlayer, wantedVal };
          break;
        }
        if (picked) break;
      }
      if (!picked) return;

      proposals.push({
        fromTeam: teamName,
        offeredPlayer: picked.offeredPlayer,
        wantedPlayer: picked.wantedPlayer,
        offeredVal: Math.round(picked.offeredVal),
        wantedVal:  Math.round(picked.wantedVal),
        reason: `${teamName}は${POSITION_NAMES[picked.posWant] || picked.posWant}を補強、あなたは${POSITION_NAMES[picked.posOffer] || picked.posOffer}を補強`,
      });
    });

    return proposals;
  }, [userTeamName, updateTrigger]);

  const acceptAIProposal = (proposal) => {
    const targetTeam = TEAMS_DATA[proposal.fromTeam];
    const myTeamData = myTeam;
    let myIdx = myTeamData.players.indexOf(proposal.wantedPlayer);
    if (myIdx === -1) myIdx = myTeamData.players.findIndex(p => p.id === proposal.wantedPlayer.id);
    let theirIdx = targetTeam.players.indexOf(proposal.offeredPlayer);
    if (theirIdx === -1) theirIdx = targetTeam.players.findIndex(p => p.id === proposal.offeredPlayer.id);
    if (myIdx === -1 || theirIdx === -1) { setTradeResult({ success: false, message: '選手が見つかりません', where: 'inbox' }); return; }

    proposal.wantedPlayer.battingOrder = 0;
    proposal.offeredPlayer.battingOrder = 0;
    cleanupPlayerReferences(myTeamData, proposal.wantedPlayer.id);
    cleanupPlayerReferences(targetTeam, proposal.offeredPlayer.id);
    myTeamData.players.splice(myIdx, 1);
    targetTeam.players.splice(theirIdx, 1);
    givePlayerToTeam(myTeamData, proposal.offeredPlayer);
    givePlayerToTeam(targetTeam, proposal.wantedPlayer);

    // 受けた所（受信提案）に残って、その枠の上に結果を出す
    setTradeResult({ success: true, message: `トレード成立！ ${proposal.wantedPlayer.name} ⇄ ${proposal.offeredPlayer.name}（${proposal.fromTeam}）`, where: 'inbox' });
    setUpdateTrigger(prev => prev + 1);
  };

  const evaluateTradeAI = () => {
    if (!selectedMyPlayer || !selectedTargetPlayer) return { accept: false, reason: '' };
    const myVal = getPlayerValue(selectedMyPlayer);
    const targetVal = getPlayerValue(selectedTargetPlayer);
    const diff = myVal - targetVal;
    const ageFactor = (selectedMyPlayer.age || 20) < (selectedTargetPlayer.age || 20) ? 10 : 0;
    const threshold = -15 + ageFactor;
    if (diff >= threshold) {
      return { accept: true, reason: '成立' };
    } else {
      return { accept: false, reason: `相手チームが拒否しました（評価差: ${Math.round(diff)}pt）` };
    }
  };

  const executeTrade = () => {
    if (!canTrade()) return;
    const result = evaluateTradeAI();

    if (result.accept) {
      const targetTeam = TEAMS_DATA[selectedTargetTeam];
      let myIdx = myTeam.players.indexOf(selectedMyPlayer);
      if (myIdx === -1) myIdx = myTeam.players.findIndex(p => p.id === selectedMyPlayer.id);
      let targetIdx = targetTeam.players.indexOf(selectedTargetPlayer);
      if (targetIdx === -1) targetIdx = targetTeam.players.findIndex(p => p.id === selectedTargetPlayer.id);

      if (myIdx === -1 || targetIdx === -1) {
        setTradeResult({ success: false, message: '選手が見つかりません', where: 'propose' });
        return;
      }

      selectedMyPlayer.battingOrder = 0;
      selectedTargetPlayer.battingOrder = 0;
      cleanupPlayerReferences(myTeam, selectedMyPlayer.id);
      cleanupPlayerReferences(targetTeam, selectedTargetPlayer.id);

      myTeam.players.splice(myIdx, 1);
      targetTeam.players.splice(targetIdx, 1);
      givePlayerToTeam(myTeam, selectedTargetPlayer);
      givePlayerToTeam(targetTeam, selectedMyPlayer);

      setTradeResult({
        success: true,
        message: `トレード成立！ ${selectedMyPlayer.name} ⇄ ${selectedTargetPlayer.name}`,
        where: 'propose',
      });
      setSelectedMyPlayer(null);
      setSelectedTargetPlayer(null);
    } else {
      setTradeResult({ success: false, message: result.reason, where: 'propose' });
    }
    setUpdateTrigger(prev => prev + 1);
  };

  const getLineupOrder = (player, teamName) => {
    const team = TEAMS_DATA[teamName];
    if (!team?.lineupSettings?.battingOrder) return null;
    const entry = team.lineupSettings.battingOrder.find(e => e.playerId === player.id);
    return entry ? entry.battingOrder : null;
  };

  const getSeasonLine = (player) => {
    const ps = player.seasonStats?.pitching;
    const bs = player.seasonStats?.batting;
    const parts = [];
    if (ps?.games) {
      const era = formatEra(ps);
      parts.push(`投${ps.games}試 ${era}ERA`);
    }
    if (bs?.games) {
      const avg = bs.atBats > 0 ? (bs.hits / bs.atBats).toFixed(3) : '.000';
      parts.push(`打${bs.games}試 ${avg} ${bs.homeruns || 0}本`);
    }
    const games = Math.max(ps?.games || 0, bs?.games || 0);
    return { games, line: parts.join(' / ') };
  };

  const PlayerRow = ({ player, isSelected, onSelect, teamName }) => {
    const val = getPlayerValue(player);
    const order = getLineupOrder(player, teamName);
    const season = getSeasonLine(player);

    return (
      <tr
        onClick={() => onSelect(player)}
        className={`cursor-pointer transition ${
          isSelected ? 'bg-blue-900/50 ring-1 ring-blue-500/40' : 'hover:bg-gray-700/40'
        } border-b border-gray-700/30`}
      >
        <td className="py-1.5 px-2">
          <div className="flex items-center gap-1.5">
            {order ? (
              <span className="text-xs bg-blue-600/50 text-blue-300 w-4 h-4 rounded flex items-center justify-center font-bold shrink-0">{order}</span>
            ) : (
              <span className="text-xs text-gray-400 w-4 text-center shrink-0">控</span>
            )}
            <span className="font-bold text-white text-sm truncate">{player.name}</span>
          </div>
        </td>
        <td className="py-1.5 px-1 text-xs text-gray-300">{POSITION_NAMES[player.position] || player.position}</td>
        <td className="py-1.5 px-1 text-xs text-gray-400 text-center">{player.age || 20}</td>
        {/* 打撃 */}
        <td className="py-1.5 px-0.5 text-xs text-center border-l border-gray-700/30"><StatVal value={player.batting?.meet || 0} /></td>
        <td className="py-1.5 px-0.5 text-xs text-center"><StatVal value={player.batting?.power || 0} /></td>
        {/* フィジカル */}
        <td className="py-1.5 px-0.5 text-xs text-center border-l border-gray-700/30"><StatVal value={player.physical?.speed || 0} /></td>
        <td className="py-1.5 px-0.5 text-xs text-center"><StatVal value={player.physical?.arm || 0} /></td>
        <td className="py-1.5 px-0.5 text-xs text-center"><StatVal value={player.fielding?.defense || 0} /></td>
        {/* 投手 */}
        <td className="py-1.5 px-0.5 text-xs text-center border-l border-gray-700/30"><StatVal value={player.pitching?.velocity || 0} isPitcherVelocity /></td>
        <td className="py-1.5 px-0.5 text-xs text-center"><StatVal value={player.pitching?.control || 0} /></td>
        <td className="py-1.5 px-0.5 text-xs text-center"><StatVal value={player.pitching?.stamina || 0} /></td>
        {/* 出場 */}
        <td className="py-1.5 px-1 text-xs text-center text-gray-300 border-l border-gray-700/30">{season.games || '-'}</td>
        <td className="py-1.5 px-1 text-xs text-gray-300 truncate max-w-[120px]">{season.line || '-'}</td>
        {/* 評価 */}
        <td className={`py-1.5 px-1.5 text-xs font-bold text-center border-l border-gray-700/30 ${tradeValueColor(val)}`}>{Math.round(val)}</td>
      </tr>
    );
  };

  /**
   * トレード画面の選手表。
   * ⚠ 自チーム側は `TeamTable`、相手チーム側は **同じ29行の thead を手書きでコピー** していた。
   *    違いはヘッダー（人数 か チーム選択の select）と、未選択のときの表示だけなので
   *    `header` / `emptyMessage` で受け取る形にして1つに畳んである。
   *    **列を足すときに片方だけ直す事故が起きるので、表をもう1つ作らないこと。**
   */
  const TeamTable = ({
    players, teamName, selectedPlayer, onSelect, title, titleColor,
    header, emptyMessage, keyPrefix,
  }) => (
    <div className="bg-surface-2 rounded-xl border border-gray-700/50 overflow-hidden flex flex-col">
      {header || (
        <div className="px-4 py-3 border-b border-gray-700/50 flex items-center gap-2">
          <h2 className={`font-semibold text-sm ${titleColor}`}>{title}</h2>
          <span className="text-xs text-gray-400">{players.length}人</span>
        </div>
      )}
      {emptyMessage ? (
        <div className="text-gray-400 text-sm text-center py-12">{emptyMessage}</div>
      ) : (
      <div className="overflow-y-auto max-h-[420px]">
        <table className="w-full text-left">
          <thead className="sticky top-0 z-10">
            <tr className="bg-surface-2 border-b border-gray-700/30 text-xs font-medium">
              <th colSpan={3} className="py-0.5 pl-2 text-gray-400">選手情報</th>
              <th colSpan={2} className="py-0.5 px-1 text-center text-blue-400/60 border-l border-gray-700/30">打撃</th>
              <th colSpan={3} className="py-0.5 px-1 text-center text-cyan-400/60 border-l border-gray-700/30">フィジカル</th>
              <th colSpan={3} className="py-0.5 px-1 text-center text-red-400/60 border-l border-gray-700/30">投手</th>
              <th colSpan={2} className="py-0.5 px-1 text-center text-green-400/60 border-l border-gray-700/30">出場</th>
              <th className="py-0.5 px-1 text-center text-gray-400 border-l border-gray-700/30">総合</th>
            </tr>
            <tr className="bg-surface-2 border-b border-gray-700/50 text-xs text-gray-300">
              <th className="py-1 pl-2 text-left font-medium">名前</th>
              <th className="py-1 px-1 font-medium">守備</th>
              <th className="py-1 px-1 text-center font-medium">齢</th>
              <th className="py-1 px-0.5 text-center font-medium border-l border-gray-700/30">ミ</th>
              <th className="py-1 px-0.5 text-center font-medium">パ</th>
              <th className="py-1 px-0.5 text-center font-medium border-l border-gray-700/30">走</th>
              <th className="py-1 px-0.5 text-center font-medium">肩</th>
              <th className="py-1 px-0.5 text-center font-medium">守</th>
              <th className="py-1 px-0.5 text-center font-medium border-l border-gray-700/30">球速</th>
              <th className="py-1 px-0.5 text-center font-medium">制球</th>
              <th className="py-1 px-0.5 text-center font-medium">ス</th>
              <th className="py-1 px-1 text-center font-medium border-l border-gray-700/30">試合</th>
              <th className="py-1 px-1 font-medium">成績</th>
              <th className="py-1 px-1 text-center font-medium border-l border-gray-700/30">評価</th>
            </tr>
          </thead>
          <tbody>
            {players.map((p, idx) => (
              <PlayerRow
                key={`${keyPrefix || teamName}-${p.id}-${idx}`}
                player={p}
                isSelected={selectedPlayer === p}
                onSelect={onSelect}
                teamName={teamName}
              />
            ))}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );

  const renderPlayerCard = (player, label, labelColor, bgColor, teamName) => {
    if (!player) return <div className="text-gray-400 text-sm text-center py-4">選手を選択してください</div>;
    const val = getPlayerValue(player);
    const order = getLineupOrder(player, teamName);
    const season = getSeasonLine(player);
    return (
      <div className={`${bgColor} rounded-xl p-4 border border-gray-700/50`}>
        <div className={`text-xs font-medium ${labelColor} mb-2`}>{label}</div>
        <div className="flex items-center gap-2 mb-2">
          {order && <span className="text-xs bg-blue-600/50 text-blue-300 px-1.5 py-0.5 rounded font-bold">{order}番</span>}
          <span className="text-white font-bold text-lg">{player.name}</span>
        </div>
        <div className="text-gray-300 text-sm mb-3">{POSITION_NAMES[player.position]} / {player.age}歳</div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs mb-3">
          <span className="text-gray-300">ミ <StatVal value={player.batting?.meet || 0} /></span>
          <span className="text-gray-300">パ <StatVal value={player.batting?.power || 0} /></span>
          <span className="text-gray-300">走 <StatVal value={player.physical?.speed || 0} /></span>
          <span className="text-gray-300">肩 <StatVal value={player.physical?.arm || 0} /></span>
          <span className="text-gray-300">守 <StatVal value={player.fielding?.defense || 0} /></span>
          <span className="text-gray-300">球速 <StatVal value={player.pitching?.velocity || 0} isPitcherVelocity /></span>
          <span className="text-gray-300">制球 <StatVal value={player.pitching?.control || 0} /></span>
          <span className="text-gray-300">スタ <StatVal value={player.pitching?.stamina || 0} /></span>
        </div>
        {season.games > 0 && (
          <div className="text-xs text-gray-400 mb-2">
            {season.games}試合 {season.line}
          </div>
        )}
        <div className={`text-sm font-bold ${tradeValueColor(val)}`}>
          評価: {Math.round(val)}pt
        </div>
      </div>
    );
  };

  return (
    <div className="mx-auto p-4 max-w-7xl">
      <div className="flex items-center justify-between mb-4">
        {/* ⚠ 見出しは地色（明るい紙）の上なので text-ink。文字を載せる枠は不透明（bg-surface-2）にする。
            半透明（gray-800/60〜80）だと紙が透けて、中の文字が読めなかった（index.css の「文字色の決まり」） */}
        <h1 className="text-xl font-bold text-ink">トレード</h1>
        {onBack && (
          <button onClick={onBack} className="btn-secondary px-3 py-1.5 rounded-lg transition text-sm">
            ← 戻る
          </button>
        )}
      </div>

      {/* タブ切り替え */}
      <div className="flex gap-1.5 mb-5 bg-gray-800/60 rounded-xl p-1.5 border border-gray-700/50 w-fit">
        <button
          onClick={() => changeTab('propose')}
          className={`px-4 py-1.5 rounded-lg text-sm font-semibold transition ${
            tradeTab === 'propose' ? 'seg-on' : 'seg'
          }`}
        >
          提案する
        </button>
        <button
          onClick={() => changeTab('inbox')}
          className={`px-4 py-1.5 rounded-lg text-sm font-semibold transition flex items-center gap-1.5 ${
            tradeTab === 'inbox' ? 'seg-on' : 'seg'
          }`}
        >
          受信提案
          {aiProposals.length > 0 && (
            <span className="btn-danger text-xs w-4 h-4 rounded-full flex items-center justify-center">
              {aiProposals.length}
            </span>
          )}
        </button>
      </div>

      {tradeTab === 'inbox' && tradeResult?.where === 'inbox' && <div className="mb-4">{resultNote('inbox')}</div>}
      {tradeTab === 'inbox' && (
        <div className="bg-surface-2 rounded-xl border border-gray-700/50 overflow-hidden mb-5">
          <div className="px-4 py-3 border-b border-gray-700/50">
            <h2 className="font-semibold text-sm text-yellow-400">ほかの球団からの提案</h2>
            <p className="text-xs text-gray-400 mt-0.5">相手チームが欲しがっている選手と引き換えに提案が来ています</p>
          </div>
          {aiProposals.length === 0 ? (
            <div className="py-10 text-center text-gray-400 text-sm">現在、受信している提案はありません</div>
          ) : (
            <div className="divide-y divide-gray-700/40">
              {aiProposals.map((proposal, i) => (
                <div key={i} className="p-4 hover:bg-gray-700/20 transition">
                  <div className="flex items-center gap-2 mb-3">
                    <span className="text-xs font-semibold text-yellow-400 bg-yellow-900/40 px-2 py-0.5 rounded-lg border border-yellow-700/40">
                      {proposal.fromTeam}
                    </span>
                    <span className="text-xs text-gray-400">からの提案</span>
                    {proposal.reason && (
                      <span className="text-xs text-gray-300 ml-1">・{proposal.reason}</span>
                    )}
                  </div>
                  <div className="grid grid-cols-[1fr_auto_1fr] gap-4 items-center mb-4">
                    {/* 放出 (ユーザー側) */}
                    <div className="bg-red-950/40 rounded-xl p-3 border border-red-900/40">
                      <div className="text-xs text-red-400 font-medium mb-1">放出（あなたの選手）</div>
                      <div className="font-bold text-white">{proposal.wantedPlayer.name}</div>
                      <div className="text-xs text-gray-300 mt-0.5">{POSITION_NAMES[proposal.wantedPlayer.position]} / {proposal.wantedPlayer.age}歳</div>
                      <AbilityLine player={proposal.wantedPlayer} />
                      <div className={`text-xs font-bold mt-2 ${tradeValueColor(proposal.wantedVal)}`}>評価 {proposal.wantedVal}pt</div>
                    </div>
                    <div className="text-xl text-yellow-400/70 font-bold text-center">⇄</div>
                    {/* 獲得 (AI側) */}
                    <div className="bg-blue-950/40 rounded-xl p-3 border border-blue-900/40">
                      <div className="text-xs text-blue-400 font-medium mb-1">獲得（相手の選手）</div>
                      <div className="font-bold text-white">{proposal.offeredPlayer.name}</div>
                      <div className="text-xs text-gray-300 mt-0.5">{POSITION_NAMES[proposal.offeredPlayer.position]} / {proposal.offeredPlayer.age}歳</div>
                      <AbilityLine player={proposal.offeredPlayer} />
                      <div className={`text-xs font-bold mt-2 ${tradeValueColor(proposal.offeredVal)}`}>評価 {proposal.offeredVal}pt</div>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setPendingTrade({ type: 'accept', proposal })}
                      className="btn-primary px-4 py-1.5 rounded-lg text-sm font-semibold transition"
                    >
                      承諾する
                    </button>
                    <button
                      onClick={() => changeTab('propose')}
                      className="px-4 py-1.5 bg-gray-700/80 hover:bg-gray-600 text-gray-300 rounded-lg text-sm transition"
                    >
                      断る
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tradeTab === 'propose' && <div className="grid grid-cols-2 gap-4 mb-5">
        <TeamTable
          players={myTeam.players || []}
          teamName={userTeamName}
          selectedPlayer={selectedMyPlayer}
          onSelect={selectMyPlayer}
          title={`${userTeamName}（自チーム）`}
          titleColor="text-blue-400"
        />

        <TeamTable
          players={TEAMS_DATA[selectedTargetTeam]?.players || []}
          teamName={selectedTargetTeam}
          selectedPlayer={selectedTargetPlayer}
          onSelect={selectTargetPlayer}
          keyPrefix="target"
          emptyMessage={selectedTargetTeam && TEAMS_DATA[selectedTargetTeam] ? null : 'チームを選択してください'}
          header={
            <div className="px-4 py-3 border-b border-gray-700/50 flex items-center gap-3">
              <h2 className="font-semibold text-sm text-red-400">相手チーム</h2>
              <select
                value={selectedTargetTeam}
                onChange={(e) => changeTargetTeam(e.target.value)}
                className="bg-gray-700/80 border border-gray-600/50 text-white text-sm px-2.5 py-1 rounded-lg"
              >
                <option value="">-- 選択 --</option>
                {tradeGroups.map(([label, teams]) => (
                  <optgroup key={label} label={label}>
                    {teams.map(t => <option key={t} value={t}>{t}</option>)}
                  </optgroup>
                ))}
              </select>
            </div>
          }
        />
      </div>}

      {tradeTab === 'propose' && (
        /* トレード内容 */
        <div className="bg-surface-2 rounded-xl border border-gray-700/50 p-5">
          <h3 className="font-semibold text-white text-sm mb-4">トレード内容</h3>
          <div className="grid grid-cols-[1fr_auto_1fr] gap-4 items-start">
            {renderPlayerCard(selectedMyPlayer, '放出', 'text-blue-400', 'bg-blue-950/40', userTeamName)}
            <div className="flex items-center justify-center pt-8 text-2xl text-yellow-400/70 font-bold">⇄</div>
            {renderPlayerCard(selectedTargetPlayer, '獲得', 'text-red-400', 'bg-red-950/40', selectedTargetTeam)}
          </div>
          <div className="text-center mt-5">
            <button
              onClick={() => canTrade() && setPendingTrade({ type: 'propose' })}
              disabled={!canTrade()}
              className={`px-6 py-2.5 rounded-lg font-semibold text-sm transition ${
                'btn-primary'
              }`}
            >
              トレード提案
            </button>
            <p className="text-xs text-gray-400 mt-2">
              相手の球団が受けるかどうかは、出す選手ともらう選手の評価の差と年齢で決まります
            </p>
            {tradeResult?.where === 'propose' && <div className="mt-3 text-left">{resultNote('propose')}</div>}
          </div>
        </div>
      )}

      {tradeTab === 'propose' && pendingTrade?.type === 'propose' && canTrade() && (
        <ConfirmBar
          title={`${selectedTargetTeam}にトレードを申し込みますか？`}
          detail={`出す: ${selectedMyPlayer.name}（${POSITION_NAMES[selectedMyPlayer.position]}・${selectedMyPlayer.age}歳）　もらう: ${selectedTargetPlayer.name}（${POSITION_NAMES[selectedTargetPlayer.position]}・${selectedTargetPlayer.age}歳）`}
          note="相手が受けると、その場で成立します。成立したトレードは取り消せません。"
          confirmLabel="申し込む"
          confirmClass="btn-warn"
          onConfirm={() => { setPendingTrade(null); executeTrade(); }}
          onCancel={() => setPendingTrade(null)}
        />
      )}
      {tradeTab === 'inbox' && pendingTrade?.type === 'accept' && (() => {
        const { proposal } = pendingTrade;
        return (
          <ConfirmBar
            title={`${proposal.fromTeam}のトレードの提案を受けますか？`}
            detail={`出す: ${proposal.wantedPlayer.name}（${POSITION_NAMES[proposal.wantedPlayer.position]}・${proposal.wantedPlayer.age}歳）　もらう: ${proposal.offeredPlayer.name}（${POSITION_NAMES[proposal.offeredPlayer.position]}・${proposal.offeredPlayer.age}歳）`}
            note="受けるとその場で成立します。成立したトレードは取り消せません。"
            confirmLabel="受ける"
            confirmClass="btn-warn"
            onConfirm={() => { setPendingTrade(null); acceptAIProposal(proposal); }}
            onCancel={() => setPendingTrade(null)}
          />
        );
      })()}
    </div>
  );
};

const TradeScreen = (props) => TEAMS_DATA[props.userTeamName]
  ? <TradeContent {...props} />
  : <div className="p-8 text-white">チームが見つかりません</div>;

export default TradeScreen;
