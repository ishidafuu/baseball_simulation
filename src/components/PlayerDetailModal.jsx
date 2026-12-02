import { useState } from 'react';
import { POSITION_NAMES, BALL_EFFECTS, PITCHING_FORM_EFFECTS, getAbilityColor, getAbilityRank, getRankColor } from '../utils/constants.js';
import { AbilityValue } from './AbilityValue.jsx';
import { AbilityRadar, playerRadarAxes } from './AbilityRadar.jsx';
import { formatInnings } from '../utils/physics.js';
import { buildPlayerStory, fameLabel } from './playerStory.js';
import AbilityHistoryChart from './AbilityHistoryChart.jsx';
import PotentialBadge from './PotentialBadge.jsx';
import { useEscapeToClose } from './useEscapeToClose.js';
import { withoutPlaceholderHighSchool } from '../utils/careerHistory.js';
import { TEAMS_DATA } from '../teams-data.js';
import { getZoneProfile, zoneHeatmap, describeZoneProfile, describeBatterShape, battingStanceOf, BATTING_STANCES } from '../game/batterZone.js';
import { getDeception, describeDeception } from '../game/deception.js';
import { getBatterType, BATTER_TYPE_LABEL, BATTER_TYPE_NOTE } from '../game/batterType.js';
import { naturalGrowthOf, naturalGrowthText, naturalGrowthColor, naturalGrowthTitle } from '../utils/naturalGrowth.js';
import { formatEra } from '../utils/pitchingRates.js';

// コース適性のヒートマップ（5×5）。内側の3×3がストライクゾーン。
// 色はパワプロ等と同じ慣習で 赤=得意（ホットゾーン） / 青=苦手（コールドゾーン）。
const zoneCellClass = (v) =>
  v >= 0.5 ? 'bg-red-600' : v >= 0.2 ? 'bg-orange-600/70'
    : v > -0.2 ? 'bg-gray-600' : v > -0.5 ? 'bg-blue-800/70' : 'bg-blue-600';

const ZoneHeatGrid = ({ player }) => {
  const profile = getZoneProfile(player);
  // 資料としての見え方なので**コースそのものの難しさ込み**。
  // これが無いと平均的な打者の四隅が中立に見えてしまう（試合画面の重ね塗りは逆に
  // この打者固有の偏りだけが欲しいので混ぜない。batterZone.js の zoneHeatmap 参照）
  const grid = zoneHeatmap(profile, { withLocation: true });
  const notes = describeZoneProfile(profile);
  return (
    <div className="bg-gray-700 rounded p-3 mb-4">
      <h3 className="text-sm font-bold text-white mb-2">
        コース適性
        <span className="ml-2 text-xs font-normal text-gray-300">赤=得意 / 青=苦手</span>
      </h3>
      {/* ⚠ 打撃フォームと体格（いしだ 2026-11-23）。内外角の得手不得手を動かす
          （オープンは内角が得意・クローズは外角が得意／小柄は内角・大柄は外角）。
          絵の偏りの「なぜ」がここに出る。キャンプのフォーム改造で変えられる */}
      <div className="text-xs text-gray-300 mb-2">
        打撃フォーム: <span className="text-white font-bold">{describeBatterShape(player)}</span>
        <span className="text-gray-400 ml-1">（{BATTING_STANCES[battingStanceOf(player)].note}）</span>
      </div>
      {/* 打者の型（野村の4分類）。能力から決まり、狙い方が変わる */}
      {(() => {
        const t = getBatterType(player);
        const color = { A: 'bg-red-900 text-red-200', B: 'bg-sky-900 text-sky-200',
          C: 'bg-amber-900 text-amber-200', D: 'bg-emerald-900 text-emerald-200' }[t];
        return (
          <div className="mb-2">
            <span className={`text-xs px-2 py-1 rounded font-bold ${color}`}>{BATTER_TYPE_LABEL[t]}</span>
            <div className="text-xs text-gray-300 mt-1">{BATTER_TYPE_NOTE[t]}</div>
          </div>
        );
      })()}
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-1">
          <div className="flex flex-col justify-between text-xs text-gray-300 h-24 py-0.5">
            <span>高</span><span>低</span>
          </div>
          <div>
            <div className="inline-block">
              {grid.map((line, row) => (
                <div key={row} className="flex">
                  {line.map((v, col) => {
                    const inZone = col >= 1 && col <= 3 && row >= 1 && row <= 3;
                    return (
                      <div key={col}
                        className={`w-5 h-5 m-px rounded-sm ${zoneCellClass(v)} ${inZone ? 'ring-1 ring-gray-200/70' : 'opacity-60'}`}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
            <div className="flex justify-between text-xs text-gray-300 mt-0.5">
              <span>外角</span><span>内角</span>
            </div>
          </div>
        </div>
        <div className="text-xs text-gray-200 space-y-1">
          {notes.length > 0
            ? notes.map((n, i) => <div key={i}>・{n}</div>)
            : <div className="text-gray-300">・目立った得手不得手はない</div>}
          <div className="text-gray-300 pt-1">枠内がストライクゾーン</div>
        </div>
      </div>
    </div>
  );
};

// 変化球をレベル別に色付けして表示（レベルは0-100なのでgetAbilityColorをそのまま使用）
const renderArsenal = (arsenal) => {
  const list = (arsenal || []).filter(p => p.type !== 'straight');
  if (list.length === 0) return '-';
  return list.map((p, i) => (
    <span key={i} className={getAbilityColor(p.level || 0)}>
      {i > 0 ? '/' : ''}{BALL_EFFECTS[p.type]?.name || p.type}{p.level}
    </span>
  ));
};

// 能力の推移の表で、前の年からの増減（増えたら緑の「+3」、減ったら赤の「-2」、同じか初年は空）
const abilityDiff = (cur, prev, key) => {
  if (!prev) return '';
  const d = cur[key] - prev[key];
  if (d > 0) return <span className="text-green-400 text-xs ml-0.5">+{d}</span>;
  if (d < 0) return <span className="text-red-400 text-xs ml-0.5">{d}</span>;
  return '';
};

// いま大学に在学中か。⚠ 在学中の選手に「出身: 法政大学」と出ていた（卒業した人の言い方）。
//   大学のチームの名簿に居る、または学年を持っていて大学の後の経歴（入団・社会人など）が無いなら在学中
const AFTER_UNIVERSITY = new Set(['corporate', 'independent', 'club', 'club_join', 'draft', 'released']);
const isEnrolledStudent = (player) => {
  const uniName = player.universityTeamName || player.universityName;
  if (!uniName) return false;
  if (TEAMS_DATA[uniName]?.players?.some(p => p.id === player.id)) return true;
  if (!player.universityYear || player.draftInfo || player.previousTeam) return false;
  return !(player.careerHistory || []).some(h => AFTER_UNIVERSITY.has(h.type));
};

// その選手が名簿に居る球団（居なければ null。自由契約・大学プール・引退した選手）
const teamOfPlayer = (player) => {
  if (player?.id == null) return null;
  for (const team of Object.values(TEAMS_DATA)) {
    if (team?.players?.some(p => p.id === player.id)) return team;
  }
  return null;
};

export default function PlayerDetailModal({ player, onClose, scoutAccuracy = 1 }) {
  const [detailTab, setDetailTab] = useState('ability');
  useEscapeToClose(onClose, !!player);

  if (!player) return null;

  const isPitcher = player.position === 'pitcher';
  const batting = player.seasonStats?.batting || {};
  const pitching = player.seasonStats?.pitching || {};
  const careerBase = isPitcher ? player.careerStats?.pitching : player.careerStats?.batting;
  const seasonCurrent = isPitcher ? pitching : batting;
  const career = careerBase ? Object.fromEntries(
    Object.keys(careerBase).map(key => [key, (careerBase[key] || 0) + (seasonCurrent[key] || 0)])
  ) : null;
  const arsenal = player.pitching?.arsenal || [];
  const formName = PITCHING_FORM_EFFECTS[player.pitching?.form]?.name || player.pitching?.form || '-';
  const catcherLead = player.catching?.lead;
  const positionFit = player.positionFitness || {};
  // 自然成長は所属球団の区分・格で決まる（`naturalGrowthOf`）。一覧から渡る選手は写しのことがあるので id で引く
  const ownTeam = teamOfPlayer(player);
  const naturalGrowth = naturalGrowthOf(player, ownTeam);

  const StatBar = ({ label, value, max = 99, isVel = false, isSta = false }) => {
    // 球速・スタミナは 0-100 に正規化してからバー長・色を決める（生値だと常に最大色になる）
    const normOf = (v) => isVel ? Math.max(0, Math.min(100, (v - 115) * 2.5))
      : isSta ? Math.max(0, Math.min(100, v / 2))
      : Math.max(0, Math.min(100, (v / max) * 100));
    const norm = normOf(value);
    const barColor = norm >= 80 ? 'bg-red-500' : norm >= 60 ? 'bg-yellow-500' : norm >= 40 ? 'bg-green-500' : 'bg-blue-500';
    // スカウト精度が低いと能力は「幅」でしか見えない（情報の霧）
    const fogged = scoutAccuracy < 0.95;
    const margin = Math.round((1 - scoutAccuracy) * (isVel ? 16 : isSta ? 24 : 16));
    const lo = Math.max(isVel ? 100 : 0, value - margin);
    const hi = value + margin;
    return (
      <div className="flex items-center gap-2 mb-1">
        <span className="text-xs text-gray-300 w-14">{label}</span>
        <div className="flex-1 bg-gray-700 rounded h-2.5 relative overflow-hidden">
          {fogged ? (
            <div className={`absolute top-0 h-2.5 ${barColor} opacity-40`}
              style={{ left: `${normOf(lo)}%`, width: `${Math.max(3, normOf(hi) - normOf(lo))}%` }} />
          ) : (
            <div className={`h-2.5 rounded ${barColor}`} style={{ width: `${norm}%` }} />
          )}
        </div>
        {fogged ? (
          <span className="text-xs font-bold w-16 text-right text-gray-300 tabular-nums">{lo}〜{hi}</span>
        ) : (
          <span className={`text-sm font-bold w-8 text-right ${getRankColor(getAbilityRank(value, isVel, isSta))}`}>{value}</span>
        )}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-surface-2 rounded-lg p-6 max-w-5xl w-full mx-4 h-[92vh] flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="flex justify-between items-center mb-4 flex-shrink-0">
          <h2 className="text-2xl font-bold text-white">
            {player.number != null && player.number <= 99 && <span className="text-gray-300 text-lg font-bold mr-1.5 tabular-nums">#{player.number}</span>}
            {player.name}
          </h2>
          <button onClick={onClose} className="text-gray-300 hover:text-white text-xl">✕</button>
        </div>

        <div className="grid grid-cols-4 gap-2 text-sm text-gray-300 mb-4 flex-shrink-0">
          <div>守備: <span className="text-white">{POSITION_NAMES[player.position] || player.position}</span></div>
          <div>年齢: <span className="text-white">{player.age || '?'}歳</span></div>
          <div>投: <span className="text-white">{player.physical?.throws === 'left' ? '左' : '右'}</span></div>
          <div>打: <span className="text-white">{player.batting?.bats === 'left' ? '左' : player.batting?.bats === 'switch' ? '両' : '右'}</span></div>
          {(player.universityTeamName || player.universityName) && (
            <div className="col-span-2">{isEnrolledStudent(player) ? '所属' : '出身'}: <span className="text-blue-300">{player.universityTeamName || player.universityName}</span></div>
          )}
        </div>

        {/* 経歴 */}
        {(() => {
          // ⚠ 名前の付いた高校と並んでいる仮の「高校卒」は出さない（下で高校の名前に書き換えるので、
          //    残すと同じ高校が2つ並ぶ。`careerHistory.js`）
          const history = withoutPlaceholderHighSchool(player.careerHistory);
          const steps = [];
          if (history.length > 0) {
            // 全国大会成績(achievement)は経路チップではなく物語タブで表示するため除外
            history.filter(h => h.type !== 'achievement').forEach(h => steps.push({ label: h.label, type: h.type }));
          } else {
            const uniName = player.universityTeamName || player.universityName;
            if (uniName) {
              steps.push({ label: player.highSchool?.name || '高校卒', type: 'highschool' });
              steps.push({ label: uniName, type: 'university' });
            }
            if (player.previousTeam) steps.push({ label: player.previousTeam, type: 'corporate' });
          }
          // highschoolステップのラベルをplayer.highSchool.nameで上書き（古いデータ対応）
          const hsName = player.highSchool?.name;
          if (hsName) {
            steps.forEach(s => { if (s.type === 'highschool') s.label = hsName; });
          }
          // careerHistoryに大学ステップがなくても、player.universityTeamNameがあれば挿入
          const uniName = player.universityTeamName || player.universityName;
          if (uniName && !steps.some(s => s.type === 'university')) {
            let insertIdx = 0;
            for (let i = steps.length - 1; i >= 0; i--) {
              if (steps[i].type === 'highschool') { insertIdx = i + 1; break; }
            }
            steps.splice(insertIdx, 0, { label: uniName, type: 'university' });
          }
          if (player.draftInfo) {
            steps.push({ label: `${player.draftInfo.year}年目 ${player.draftInfo.round}巡目入団`, type: 'draft' });
          }
          if (steps.length === 0) return null;
          // club は「どこにも入団できなかった選手の受け皿」。経歴にこれが挟まっていると
          // 「苦労してここまで来た」と一目で分かる
          const typeColor = { highschool: 'bg-gray-600', university: 'bg-blue-900/60 text-blue-300', corporate: 'bg-green-900/60 text-green-300', independent: 'bg-orange-900/60 text-orange-300', club: 'bg-purple-900/60 text-purple-300', club_join: 'bg-purple-900/60 text-purple-300', released: 'bg-red-900/60 text-red-300', draft: 'bg-yellow-900/60 text-yellow-300' };
          return (
            <div className="flex items-center gap-1 text-sm mb-4 flex-wrap flex-shrink-0">
              {steps.map((s, i) => (
                <span key={i} className="flex items-center gap-1">
                  {i > 0 && <span className="text-gray-400 mx-0.5">&rarr;</span>}
                  <span className={`px-2 py-0.5 rounded text-xs font-medium ${typeColor[s.type] || 'bg-gray-700 text-gray-200'}`}>{s.label}</span>
                </span>
              ))}
            </div>
          );
        })()}

        {/* 全国大会成績（🏆）*/}
        {(() => {
          const achievements = (player.careerHistory || []).filter(h => h.type === 'achievement');
          if (achievements.length === 0) return null;
          return (
            <div className="flex flex-wrap gap-1 mb-4 flex-shrink-0">
              {achievements.map((a, i) => (
                <span key={i} className={`text-xs rounded px-1.5 py-0.5 ${a.result === '優勝' ? 'bg-yellow-900/50 text-yellow-200 border border-yellow-700/50' : 'bg-surface-2 text-gray-300 border border-gray-600/50'}`}>
                  🏆 {a.grade ? `${a.grade}年時 ` : ''}{a.tournament}{a.result}
                </span>
              ))}
            </div>
          );
        })()}

        {/* タブ切り替え */}
        <div className="flex gap-1 mb-4 border-b border-gray-600 flex-shrink-0">
          {['ability', 'story', 'stats', 'abilityHistory'].map(tab => (
            <button key={tab}
              className={`px-4 py-2 text-sm font-bold rounded-t transition ${detailTab === tab ? 'bg-gray-700 text-white' : 'text-gray-300 hover:text-white'}`}
              onClick={() => setDetailTab(tab)}
            >
              {tab === 'ability' ? '能力' : tab === 'story' ? '物語' : tab === 'stats' ? '年度別成績' : '年度別能力値'}
            </button>
          ))}
        </div>

        {/* タブコンテンツ */}
        <div className="flex-1 overflow-y-auto min-h-0">

          {detailTab === 'ability' && (<>
            {/* 将来性（ポテンシャル）評価 */}
            <div className="mb-3">
              <PotentialBadge player={player} scoutAccuracy={scoutAccuracy} />
            </div>
            {/* 能力レーダー（能力バランスを一目で） */}
            <div className="flex justify-center mb-3">
              <AbilityRadar axes={playerRadarAxes(player)} size={220} />
            </div>
            <div className="grid grid-cols-3 gap-4 mb-4">
              {/* フィジカル系 */}
              <div className="bg-gray-700 rounded p-3">
                <h3 className="text-sm font-bold text-blue-300 mb-2">フィジカル系</h3>
                <StatBar label="走力" value={player.physical?.speed || 0} />
                <StatBar label="肩力" value={player.physical?.arm || 0} />
                <div className="border-t border-gray-600 mt-2 pt-2">
                  <StatBar label="体力" value={player.physical?.bodyStamina || 50} />
                  <StatBar label="回復" value={player.physical?.recovery || 50} />
                </div>
                <div className="border-t border-gray-600 mt-2 pt-2">
                  <StatBar label="体幹" value={player.physical?.muscle ?? 50} />
                  <StatBar label="器用さ" value={player.physical?.dexterity ?? 50} />
                  {/* 器用さは「新しい形を身につけられるか」の物差し。バーだけ出しても
                      何に効くか分からないので、キャンプで実際に選ぶ4つを名前で出す
                      （出どころ(deception)に短い説明を添えてあるのと同じ扱い）。 */}
                  <div className="text-xs text-gray-300 mt-1 leading-snug">
                    {(player.physical?.dexterity ?? 50) >= 65 ? '器用。フォーム改造・球種習得・打席変更・サブポジ習得が決まりやすい'
                      : (player.physical?.dexterity ?? 50) <= 35 ? '不器用。フォーム改造・球種習得・打席変更・サブポジ習得は決まりにくい'
                      : '新しい形（フォーム・球種・打席・守備位置）の覚えやすさ'}
                  </div>
                </div>
                <div className="border-t border-gray-600 mt-2 pt-2 text-xs text-gray-300 space-y-1">
                  <div>体格: <span className="text-white">{player.physical?.build === 'large' ? '大柄' : player.physical?.build === 'small' ? '小柄' : '中肉'}</span></div>
                  {/* ⚠ **2つ並べる**（いしだ 2026-11-22「各選手の詳細能力の成長の素質に、
                      成長係数を表示してください」）。
                      ・成長係数 … 年齢を含まない素の個性（0.30〜1.80）。年齢曲線を
                        0.1ごとに0.8歳ずらし、キャンプの伸びと止まる年齢も決める
                      ・自然成長 … 年齢・出場量こみの「来季1能力あたり何点動くか」 */}
                  <div>成長係数: <span className="text-white font-bold" title="能力の伸びやすさの素（年齢を含まない）。出場で積み・疲れたまま出ると削れる変動こみ">
                    {Math.max(0.3, Math.min(1.8, (player.growthPotential ?? 1.0) + (player.growthModifier || 0))).toFixed(2)}
                  </span></div>
                  <div>自然成長: <span className={`font-bold ${naturalGrowthColor(naturalGrowth)}`} title={naturalGrowthTitle(player, ownTeam)}>
                    {naturalGrowthText(naturalGrowth)}
                  </span>{naturalGrowth !== null && <span className="text-gray-400">/年</span>}</div>
                </div>
              </div>

              {/* 技術系 */}
              <div className="bg-gray-700 rounded p-3">
                <h3 className="text-sm font-bold text-green-300 mb-2">技術系</h3>
                {player.batting && (<>
                  <div className="text-xs text-gray-400 mb-1">打撃・走塁</div>
                  <StatBar label="ミート" value={player.batting?.meet || 0} />
                  <StatBar label="パワー" value={player.batting?.power || 0} />
                  <StatBar label="選球眼" value={player.batting?.eye || 0} />
                  <StatBar label="盗塁" value={player.batting?.steal || 0} />
                  <StatBar label="バント" value={player.batting?.bunt || 0} />
                </>)}
                <div className={player.batting ? 'border-t border-gray-600 mt-2 pt-2' : ''}>
                  <div className="text-xs text-gray-400 mb-1">守備</div>
                  <StatBar label="守備" value={player.fielding?.defense || 0} />
                  {catcherLead !== undefined && <StatBar label="リード" value={catcherLead} />}
                </div>
              </div>

              {/* 精神系 + 投球系 */}
              <div className="bg-gray-700 rounded p-3">
                <h3 className="text-sm font-bold text-yellow-300 mb-2">精神系</h3>
                <StatBar label="プロ意識" value={player.personality?.discipline || 50} />
                <StatBar label="精神力" value={player.personality?.mental || 50} />
                {player.pitching && (<>
                  <div className="border-t border-gray-600 mt-3 pt-2">
                    <h3 className="text-sm font-bold text-red-300 mb-2">投球系</h3>
                    <StatBar label="球速" value={player.pitching?.velocity || 0} isVel />
                    <StatBar label="制球" value={player.pitching?.control || 0} />
                    <StatBar label="スタミナ" value={player.pitching?.stamina || 0} isSta />
                    <StatBar label="回転" value={player.pitching?.spinRate ?? 50} />
                    {/* 球の出どころ。球速でも変化球でもない第3の軸（deception.js） */}
                    <StatBar label="出どころ" value={getDeception(player)} />
                    {describeDeception(getDeception(player)) && (
                      <div className="text-xs text-gray-300 mt-0.5">
                        {describeDeception(getDeception(player))}
                      </div>
                    )}
                    <div className="mt-2 text-xs text-gray-300">
                      フォーム: <span className="text-white">{formName}</span>
                    </div>
                    <div className="mt-2">
                      <div className="text-xs text-gray-400 mb-1">変化球</div>
                      {arsenal.filter(p => p.type !== 'straight').length > 0
                        ? arsenal.filter(p => p.type !== 'straight').map((pitch, i) => (
                          <div key={i} className="flex items-center gap-2 mb-0.5">
                            <span className="text-xs text-white w-20">{BALL_EFFECTS[pitch.type]?.name || pitch.type}</span>
                            <div className="flex-1 bg-gray-600 rounded h-2">
                              <div className={`h-2 rounded ${pitch.level >= 80 ? 'bg-red-500' : pitch.level >= 60 ? 'bg-yellow-500' : pitch.level >= 40 ? 'bg-green-500' : 'bg-blue-500'}`} style={{ width: `${pitch.level}%` }} />
                            </div>
                            <span className={`text-xs font-bold ${getAbilityColor(pitch.level)}`}>{pitch.level}</span>
                          </div>
                        ))
                        : <div className="text-xs text-gray-400">なし</div>
                      }
                    </div>
                  </div>
                </>)}
              </div>
            </div>

            {/* ポジション適性 */}
            <div className="bg-gray-700 rounded p-3 mb-4">
              <h3 className="text-sm font-bold text-white mb-2">ポジション適性</h3>
              <div className="grid grid-cols-3 gap-1">
                {['pitcher', 'catcher', 'first', 'second', 'third', 'short', 'left', 'center', 'right'].map(pos => (
                  <div key={pos} className="flex items-center gap-1">
                    <span className="text-xs text-gray-300 w-8">{POSITION_NAMES[pos]?.slice(0, 2) || pos}</span>
                    <div className="flex-1 bg-gray-600 rounded h-2">
                      <div className={`h-2 rounded ${(positionFit[pos] || 0) >= 80 ? 'bg-red-500' : (positionFit[pos] || 0) >= 50 ? 'bg-yellow-500' : 'bg-gray-500'}`}
                        style={{ width: `${positionFit[pos] || 0}%` }} />
                    </div>
                    <span className={`text-xs w-6 text-right ${getAbilityColor(positionFit[pos] || 0)}`}>{positionFit[pos] || 0}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* コース適性（内外角・高低の得手不得手）。投手には出さない */}
            {!isPitcher && player.batting && <ZoneHeatGrid player={player} />}
          </>)}

          {/* 物語タブ: キャリアの歩みを時系列で可視化 */}
          {detailTab === 'story' && (() => {
            const { events, titles, breakoutYear } = buildPlayerStory(player);
            const fame = fameLabel(player.fame);
            const DOT = {
              gray: 'bg-gray-500', blue: 'bg-blue-500', green: 'bg-green-500',
              orange: 'bg-orange-500', teal: 'bg-teal-500', red: 'bg-red-500', yellow: 'bg-yellow-400',
            };
            const CARD = {
              gray: 'border-gray-600 bg-gray-700/40', blue: 'border-blue-700/50 bg-blue-900/20',
              green: 'border-green-700/50 bg-green-900/20', orange: 'border-orange-700/50 bg-orange-900/20',
              teal: 'border-teal-700/50 bg-teal-900/20', red: 'border-red-700/50 bg-red-900/20',
              yellow: 'border-yellow-700/50 bg-yellow-900/20',
            };
            return (
              <div className="space-y-4">
                {/* サマリー: 知名度 + 獲得タイトル */}
                <div className="bg-gray-700/50 rounded-lg p-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                  <div className="text-sm">
                    <span className="text-gray-300">知名度</span>
                    <span className={`ml-2 font-bold ${fame.color}`}>{fame.text}</span>
                    <span className="ml-1 text-xs text-gray-400">({player.fame || 0})</span>
                  </div>
                  {titles.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-gray-300 text-sm mr-1">タイトル</span>
                      {titles.map((t, i) => (
                        <span key={i} className="px-2 py-0.5 rounded text-xs font-bold bg-yellow-900/50 text-yellow-300 border border-yellow-700/40">
                          🏆 {t.title}{t.count > 1 ? ` ×${t.count}` : ''}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="text-xs text-gray-400">タイトル獲得なし</span>
                  )}
                </div>

                {/* タイムライン */}
                {events.length === 0 ? (
                  <div className="text-gray-300 text-sm text-center py-8">経歴データがありません</div>
                ) : (
                  <div className="relative pl-6">
                    {/* 縦のレール */}
                    <div className="absolute left-[7px] top-2 bottom-2 w-0.5 bg-gray-600" />
                    <div className="space-y-2">
                      {events.map((ev, i) => (
                        <div key={i} className="relative">
                          {/* ドット */}
                          <div className={`absolute -left-[22px] top-2.5 w-3.5 h-3.5 rounded-full border-2 border-gray-800 ${DOT[ev.color] || 'bg-gray-500'}`} />
                          <div className={`rounded-lg border px-3 py-2 ${CARD[ev.color] || CARD.gray}`}>
                            <div className="flex items-center gap-2">
                              <span className="text-base leading-none">{ev.icon}</span>
                              <span className="font-bold text-white text-sm">{ev.title}</span>
                              {ev.year != null && (
                                <span className="ml-auto text-xs text-gray-300 tabular-nums">{ev.year}年目</span>
                              )}
                            </div>
                            {ev.detail && (
                              <div className="text-xs text-gray-300 mt-0.5 ml-6">{ev.detail}</div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {breakoutYear != null && (
                  <div className="text-xs text-gray-300 text-center">
                    🔥 は年度別能力値の伸びから自動検出した「飛躍の年」です
                  </div>
                )}
              </div>
            );
          })()}

          {/* 年度別成績タブ */}
          {detailTab === 'stats' && (() => {
            const history = player.statsHistory || [];
            if (history.length === 0 && (!batting.games && !pitching.games)) {
              return <div className="text-gray-300 text-sm text-center py-8">まだシーズン成績がありません</div>;
            }
            return isPitcher ? (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-gray-300">
                  <thead>
                    <tr className="border-b border-gray-600 text-gray-300">
                      <th className="px-2 py-1 text-left">年</th>
                      <th className="px-2 py-1 text-center">試</th>
                      <th className="px-2 py-1 text-center">勝</th>
                      <th className="px-2 py-1 text-center">敗</th>
                      <th className="px-2 py-1 text-center">S</th>
                      <th className="px-2 py-1 text-center">H</th>
                      <th className="px-2 py-1 text-center">回</th>
                      <th className="px-2 py-1 text-center">防御率</th>
                      <th className="px-2 py-1 text-center">奪三振</th>
                      <th className="px-2 py-1 text-center">与四球</th>
                      <th className="px-2 py-1 text-center">失点</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((h, i) => {
                      const p = h.pitching || {};
                      const era = formatEra(p, '-.--');
                      return (
                        <tr key={i} className="border-b border-gray-700 hover:bg-gray-700">
                          <td className="px-2 py-1 text-white font-bold">{h.year}年目</td>
                          <td className="px-2 py-1 text-center">{p.games || 0}</td>
                          <td className="px-2 py-1 text-center">{p.wins || 0}</td>
                          <td className="px-2 py-1 text-center">{p.losses || 0}</td>
                          <td className="px-2 py-1 text-center">{p.saves || 0}</td>
                          <td className="px-2 py-1 text-center">{p.holds || 0}</td>
                          <td className="px-2 py-1 text-center">{p.inningsPitched > 0 ? formatInnings(p.inningsPitched) : '0'}</td>
                          <td className="px-2 py-1 text-center text-yellow-400">{era}</td>
                          <td className="px-2 py-1 text-center">{p.strikeouts || 0}</td>
                          <td className="px-2 py-1 text-center">{p.walks || 0}</td>
                          <td className="px-2 py-1 text-center">{p.runsAllowed || 0}</td>
                        </tr>
                      );
                    })}
                    {pitching.games > 0 && (
                      <tr className="border-b border-gray-700 bg-surface-2 hover:bg-gray-700">
                        <td className="px-2 py-1 text-cyan-400 font-bold">今季</td>
                        <td className="px-2 py-1 text-center">{pitching.games || 0}</td>
                        <td className="px-2 py-1 text-center">{pitching.wins || 0}</td>
                        <td className="px-2 py-1 text-center">{pitching.losses || 0}</td>
                        <td className="px-2 py-1 text-center">{pitching.saves || 0}</td>
                        <td className="px-2 py-1 text-center">{pitching.holds || 0}</td>
                        <td className="px-2 py-1 text-center">{pitching.inningsPitched > 0 ? formatInnings(pitching.inningsPitched) : '0'}</td>
                        <td className="px-2 py-1 text-center text-yellow-400">{formatEra(pitching, '-.--')}</td>
                        <td className="px-2 py-1 text-center">{pitching.strikeouts || 0}</td>
                        <td className="px-2 py-1 text-center">{pitching.walks || 0}</td>
                        <td className="px-2 py-1 text-center">{pitching.runsAllowed || 0}</td>
                      </tr>
                    )}
                    {career && (
                      <tr className="border-t-2 border-gray-500 font-bold text-white">
                        <td className="px-2 py-1">通算</td>
                        <td className="px-2 py-1 text-center">{career.games || 0}</td>
                        <td className="px-2 py-1 text-center">{career.wins || 0}</td>
                        <td className="px-2 py-1 text-center">{career.losses || 0}</td>
                        <td className="px-2 py-1 text-center">{career.saves || 0}</td>
                        <td className="px-2 py-1 text-center">{career.holds || 0}</td>
                        <td className="px-2 py-1 text-center">{career.inningsPitched > 0 ? formatInnings(career.inningsPitched) : '0'}</td>
                        <td className="px-2 py-1 text-center text-yellow-400">{formatEra(career, '-.--')}</td>
                        <td className="px-2 py-1 text-center">{career.strikeouts || 0}</td>
                        <td className="px-2 py-1 text-center">{career.walks || 0}</td>
                        <td className="px-2 py-1 text-center">{career.runsAllowed || 0}</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-gray-300">
                  <thead>
                    <tr className="border-b border-gray-600 text-gray-300">
                      <th className="px-2 py-1 text-left">年</th>
                      <th className="px-2 py-1 text-center">試</th>
                      <th className="px-2 py-1 text-center">打率</th>
                      <th className="px-2 py-1 text-center">打席</th>
                      <th className="px-2 py-1 text-center">安打</th>
                      <th className="px-2 py-1 text-center">二塁打</th>
                      <th className="px-2 py-1 text-center">三塁打</th>
                      <th className="px-2 py-1 text-center">HR</th>
                      <th className="px-2 py-1 text-center">打点</th>
                      <th className="px-2 py-1 text-center">盗塁</th>
                      <th className="px-2 py-1 text-center">四球</th>
                      <th className="px-2 py-1 text-center">三振</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((h, i) => {
                      const b = h.batting || {};
                      const avg = b.atBats > 0 ? (b.hits / b.atBats).toFixed(3) : '.000';
                      return (
                        <tr key={i} className="border-b border-gray-700 hover:bg-gray-700">
                          <td className="px-2 py-1 text-white font-bold">{h.year}年目</td>
                          <td className="px-2 py-1 text-center">{b.games || 0}</td>
                          <td className="px-2 py-1 text-center text-yellow-400">{avg}</td>
                          <td className="px-2 py-1 text-center">{b.atBats || 0}</td>
                          <td className="px-2 py-1 text-center">{b.hits || 0}</td>
                          <td className="px-2 py-1 text-center">{b.doubles || 0}</td>
                          <td className="px-2 py-1 text-center">{b.triples || 0}</td>
                          <td className="px-2 py-1 text-center">{b.homeruns || 0}</td>
                          <td className="px-2 py-1 text-center">{b.rbis || 0}</td>
                          <td className="px-2 py-1 text-center">{b.stolenBases || 0}</td>
                          <td className="px-2 py-1 text-center">{b.walks || 0}</td>
                          <td className="px-2 py-1 text-center">{b.strikeouts || 0}</td>
                        </tr>
                      );
                    })}
                    {batting.games > 0 && (
                      <tr className="border-b border-gray-700 hover:bg-gray-700">
                        <td className="px-2 py-1 text-cyan-400 font-bold">今季</td>
                        <td className="px-2 py-1 text-center">{batting.games || 0}</td>
                        <td className="px-2 py-1 text-center text-yellow-400">{batting.atBats > 0 ? (batting.hits / batting.atBats).toFixed(3) : '.000'}</td>
                        <td className="px-2 py-1 text-center">{batting.atBats || 0}</td>
                        <td className="px-2 py-1 text-center">{batting.hits || 0}</td>
                        <td className="px-2 py-1 text-center">{batting.doubles || 0}</td>
                        <td className="px-2 py-1 text-center">{batting.triples || 0}</td>
                        <td className="px-2 py-1 text-center">{batting.homeruns || 0}</td>
                        <td className="px-2 py-1 text-center">{batting.rbis || 0}</td>
                        <td className="px-2 py-1 text-center">{batting.stolenBases || 0}</td>
                        <td className="px-2 py-1 text-center">{batting.walks || 0}</td>
                        <td className="px-2 py-1 text-center">{batting.strikeouts || 0}</td>
                      </tr>
                    )}
                    {career && (
                      <tr className="border-t-2 border-gray-500 font-bold text-white">
                        <td className="px-2 py-1">通算</td>
                        <td className="px-2 py-1 text-center">{career.games || 0}</td>
                        <td className="px-2 py-1 text-center text-yellow-400">{career.atBats > 0 ? (career.hits / career.atBats).toFixed(3) : '.000'}</td>
                        <td className="px-2 py-1 text-center">{career.atBats || 0}</td>
                        <td className="px-2 py-1 text-center">{career.hits || 0}</td>
                        <td className="px-2 py-1 text-center">{career.doubles || 0}</td>
                        <td className="px-2 py-1 text-center">{career.triples || 0}</td>
                        <td className="px-2 py-1 text-center">{career.homeruns || 0}</td>
                        <td className="px-2 py-1 text-center">{career.rbis || 0}</td>
                        <td className="px-2 py-1 text-center">{career.stolenBases || 0}</td>
                        <td className="px-2 py-1 text-center">{career.walks || 0}</td>
                        <td className="px-2 py-1 text-center">{career.strikeouts || 0}</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            );
          })()}

          {/* 年度別能力値タブ */}
          {detailTab === 'abilityHistory' && (() => {
            const history = player.statsHistory || [];
            const hasAbilityData = history.some(h => h.abilities);
            if (!hasAbilityData) {
              return <div className="text-gray-300 text-sm text-center py-8">まだ能力値の履歴がありません（Year2以降に記録されます）</div>;
            }
            const entriesWithAbilities = history.filter(h => h.abilities);
            return (<>
            <div className="mb-3 bg-gray-900/40 rounded-lg p-2 border border-gray-700/50">
              <div className="text-xs font-bold text-cyan-300 mb-1 px-1">能力推移</div>
              <AbilityHistoryChart player={player} isPitcher={isPitcher} />
            </div>
            {isPitcher ? (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-gray-300">
                  <thead>
                    <tr className="border-b border-gray-600 text-gray-300">
                      <th className="px-2 py-1 text-left">年</th>
                      <th className="px-2 py-1 text-center">年齢</th>
                      <th className="px-2 py-1 text-center">球速</th>
                      <th className="px-2 py-1 text-center">制球</th>
                      <th className="px-2 py-1 text-center">スタミナ</th>
                      <th className="px-2 py-1 text-center">ミート</th>
                      <th className="px-2 py-1 text-center">パワー</th>
                      <th className="px-2 py-1 text-center">走力</th>
                      <th className="px-2 py-1 text-center">守備</th>
                      <th className="px-2 py-1 text-left pl-4">変化球</th>
                    </tr>
                  </thead>
                  <tbody>
                    {entriesWithAbilities.map((h, i) => {
                      const a = h.abilities;
                      const prevA = i > 0 ? entriesWithAbilities[i - 1].abilities : null;
                      return (
                        <tr key={i} className="border-b border-gray-700 hover:bg-gray-700">
                          <td className="px-2 py-1 text-white font-bold">{i + 1}年目</td>
                          <td className="px-2 py-1 text-center">{a.age}歳</td>
                          <td className="px-2 py-1 text-center"><AbilityValue value={a.velocity} isVel />{abilityDiff(a, prevA, 'velocity')}</td>
                          <td className="px-2 py-1 text-center"><span className={getAbilityColor(a.control)}>{a.control}</span>{abilityDiff(a, prevA, 'control')}</td>
                          <td className="px-2 py-1 text-center"><AbilityValue value={a.stamina} isSta />{abilityDiff(a, prevA, 'stamina')}</td>
                          <td className="px-2 py-1 text-center"><span className={getAbilityColor(a.meet)}>{a.meet}</span>{abilityDiff(a, prevA, 'meet')}</td>
                          <td className="px-2 py-1 text-center"><span className={getAbilityColor(a.power)}>{a.power}</span>{abilityDiff(a, prevA, 'power')}</td>
                          <td className="px-2 py-1 text-center"><span className={getAbilityColor(a.speed)}>{a.speed}</span>{abilityDiff(a, prevA, 'speed')}</td>
                          <td className="px-2 py-1 text-center"><span className={getAbilityColor(a.defense)}>{a.defense}</span>{abilityDiff(a, prevA, 'defense')}</td>
                          <td className="px-2 py-1 text-left pl-4 text-xs">{renderArsenal(a.arsenal)}</td>
                        </tr>
                      );
                    })}
                    <tr className="border-t-2 border-gray-500 font-bold">
                      <td className="px-2 py-1 text-cyan-400">現在</td>
                      <td className="px-2 py-1 text-center text-white">{player.age}歳</td>
                      <td className="px-2 py-1 text-center"><AbilityValue value={player.pitching?.velocity || 0} isVel /></td>
                      <td className="px-2 py-1 text-center"><span className={getAbilityColor(player.pitching?.control || 0)}>{player.pitching?.control || 0}</span></td>
                      <td className="px-2 py-1 text-center"><AbilityValue value={player.pitching?.stamina || 0} isSta /></td>
                      <td className="px-2 py-1 text-center"><span className={getAbilityColor(player.batting?.meet || 0)}>{player.batting?.meet || 0}</span></td>
                      <td className="px-2 py-1 text-center"><span className={getAbilityColor(player.batting?.power || 0)}>{player.batting?.power || 0}</span></td>
                      <td className="px-2 py-1 text-center"><span className={getAbilityColor(player.physical?.speed || 0)}>{player.physical?.speed || 0}</span></td>
                      <td className="px-2 py-1 text-center"><span className={getAbilityColor(player.fielding?.defense || 0)}>{player.fielding?.defense || 0}</span></td>
                      <td className="px-2 py-1 text-left pl-4 text-xs">{renderArsenal(player.pitching?.arsenal)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-gray-300">
                  <thead>
                    <tr className="border-b border-gray-600 text-gray-300">
                      <th className="px-2 py-1 text-left">年</th>
                      <th className="px-2 py-1 text-center">年齢</th>
                      <th className="px-2 py-1 text-center">ミート</th>
                      <th className="px-2 py-1 text-center">パワー</th>
                      <th className="px-2 py-1 text-center">走力</th>
                      <th className="px-2 py-1 text-center">肩力</th>
                      <th className="px-2 py-1 text-center">守備</th>
                      <th className="px-2 py-1 text-center">選球眼</th>
                      <th className="px-2 py-1 text-center">盗塁</th>
                      {player.catching?.lead !== undefined && <th className="px-2 py-1 text-center">リード</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {entriesWithAbilities.map((h, i) => {
                      const a = h.abilities;
                      const prevA = i > 0 ? entriesWithAbilities[i - 1].abilities : null;
                      return (
                        <tr key={i} className="border-b border-gray-700 hover:bg-gray-700">
                          <td className="px-2 py-1 text-white font-bold">{i + 1}年目</td>
                          <td className="px-2 py-1 text-center">{a.age}歳</td>
                          <td className="px-2 py-1 text-center"><span className={getAbilityColor(a.meet)}>{a.meet}</span>{abilityDiff(a, prevA, 'meet')}</td>
                          <td className="px-2 py-1 text-center"><span className={getAbilityColor(a.power)}>{a.power}</span>{abilityDiff(a, prevA, 'power')}</td>
                          <td className="px-2 py-1 text-center"><span className={getAbilityColor(a.speed)}>{a.speed}</span>{abilityDiff(a, prevA, 'speed')}</td>
                          <td className="px-2 py-1 text-center"><span className={getAbilityColor(a.arm)}>{a.arm}</span>{abilityDiff(a, prevA, 'arm')}</td>
                          <td className="px-2 py-1 text-center"><span className={getAbilityColor(a.defense)}>{a.defense}</span>{abilityDiff(a, prevA, 'defense')}</td>
                          <td className="px-2 py-1 text-center"><span className={getAbilityColor(a.eye)}>{a.eye}</span>{abilityDiff(a, prevA, 'eye')}</td>
                          <td className="px-2 py-1 text-center"><span className={getAbilityColor(a.steal)}>{a.steal}</span>{abilityDiff(a, prevA, 'steal')}</td>
                          {a.catcherLead !== undefined && <td className="px-2 py-1 text-center"><span className={getAbilityColor(a.catcherLead)}>{a.catcherLead}</span>{abilityDiff(a, prevA, 'catcherLead')}</td>}
                        </tr>
                      );
                    })}
                    <tr className="border-t-2 border-gray-500 font-bold">
                      <td className="px-2 py-1 text-cyan-400">現在</td>
                      <td className="px-2 py-1 text-center text-white">{player.age}歳</td>
                      <td className="px-2 py-1 text-center"><span className={getAbilityColor(player.batting?.meet || 0)}>{player.batting?.meet || 0}</span></td>
                      <td className="px-2 py-1 text-center"><span className={getAbilityColor(player.batting?.power || 0)}>{player.batting?.power || 0}</span></td>
                      <td className="px-2 py-1 text-center"><span className={getAbilityColor(player.physical?.speed || 0)}>{player.physical?.speed || 0}</span></td>
                      <td className="px-2 py-1 text-center"><span className={getAbilityColor(player.physical?.arm || 0)}>{player.physical?.arm || 0}</span></td>
                      <td className="px-2 py-1 text-center"><span className={getAbilityColor(player.fielding?.defense || 0)}>{player.fielding?.defense || 0}</span></td>
                      <td className="px-2 py-1 text-center"><span className={getAbilityColor(player.batting?.eye || 0)}>{player.batting?.eye || 0}</span></td>
                      <td className="px-2 py-1 text-center"><span className={getAbilityColor(player.batting?.steal || 0)}>{player.batting?.steal || 0}</span></td>
                      {player.catching?.lead !== undefined && <td className="px-2 py-1 text-center"><span className={getAbilityColor(player.catching?.lead || 0)}>{player.catching?.lead || 0}</span></td>}
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
            </>);
          })()}

        </div>{/* end タブコンテンツ */}
      </div>
    </div>
  );
}
