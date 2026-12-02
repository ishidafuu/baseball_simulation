import React, { useState } from 'react';
import { posTone } from '../online/api.js';
import { SegmentBar, Segments } from './SoloSegments.jsx';
import '../online/online.css';
import { TEAMS_DATA } from '../teams-data.js';
import LineupSettingScreen from './LineupSettingScreen.jsx';
import { ScreenShell, ScreenHeader } from './GameUIComponents.jsx';
import { AbilityValue, OverallBadge } from './AbilityValue.jsx';
import { ensureTeamJerseyNumbers } from '../utils/jerseyNumbers.js';
import { ACTIVE_LIMIT, autoSelectActive, playerScore } from '../university/activeRoster.js';
import { pitchingFromTeam, writePitching, fillVacantStarters } from './lineup/soloPitchingEdit.js';

const POS_NAMES = {
  pitcher: '投', catcher: '捕', first: '一', second: '二',
  third: '三', short: '遊', left: '左', center: '中', right: '右'
};
const POS_ORDER = ['pitcher', 'catcher', 'first', 'second', 'third', 'short', 'left', 'center', 'right'];
// ⚠ 自動選択と点の付け方は `src/university/activeRoster.js`（大学モードを始めたときと同じもの）
export { ACTIVE_LIMIT, autoSelectActive } from '../university/activeRoster.js';

// --- ベンチ登録の表（#14。オンラインのスタメン設定と同じ表 `.online-lineup-table`） ---
// ⚠ 以前は1人1枚のカード（`PlayerCard`）を2列に積んでいた。オンラインの画面と見た目を
//    そろえるため、1行1人・列に能力の表にした（2026-11-29 先方 Issue #14）。
// ⚠ 枠が満員のときは、ベンチ外の選手を押すと「選択中」（`picked`）になり、続けて登録選手を
//    押すと2人を入れ替える（S11。スタメン設定の「2回押して入れ替え」と同じ操作）。
// ⚠ **「移動できない」行を薄くしないこと**（`opacity` で選手名が 2.87:1 まで落ちていた）。
//    操作できないことは カーソル・ツールチップ・「先発」の札・右端の列が担う。
// ⚠ オンラインの部品のクラスなので `.online.online-desktop.online-embed` の中に置く。
//    中に一人用（Tailwind）のボタンを入れないこと（`.online button` が上書きする）。
const PITCHER_COLUMNS = [
  { key: 'velocity', label: '球速', render: (p) => <AbilityValue value={p.pitching?.velocity || 0} isVel /> },
  { key: 'control', label: '制球', render: (p) => <AbilityValue value={p.pitching?.control || 0} /> },
  { key: 'stamina', label: 'スタ', title: 'スタミナ', render: (p) => <AbilityValue value={p.pitching?.stamina || 0} isSta /> },
  { key: 'arsenal', label: '変化', title: '変化球の数', render: (p) => `${p.pitching?.arsenal?.length || 0}種` },
  { key: 'none', label: '', render: () => null },
];
const FIELDER_COLUMNS = [
  { key: 'meet', label: 'ミート', render: (p) => <AbilityValue value={p.batting?.meet || 0} /> },
  { key: 'power', label: 'パワー', render: (p) => <AbilityValue value={p.batting?.power || 0} /> },
  { key: 'speed', label: '走力', render: (p) => <AbilityValue value={p.physical?.speed || 0} /> },
  { key: 'arm', label: '肩力', render: (p) => <AbilityValue value={p.physical?.arm || 0} /> },
  { key: 'defense', label: '守備', render: (p) => <AbilityValue value={p.fielding?.defense || 0} /> },
];

const rowTitle = ({ isActive, isStarter, picked, canSwap, swapWith }) => {
  if (isActive) return isStarter ? 'スタメン出場中のため変更不可' : swapWith ? `${swapWith}と入れ替え` : 'ベンチ外に移動';
  if (picked) return '選択中（もう一度押すと取り消し）';
  return canSwap ? '選ぶ（続けて登録選手を押すと入れ替え）' : '登録選手に追加';
};

const BenchRow = ({ player, columns, isActive, isStarter, picked = false, canSwap = false, swapWith = null, onClick }) => {
  const blocked = isActive && isStarter;
  const grade = player.universityYear ? `${player.universityYear}年` : `${player.age}歳`;
  // ⚠ 満員のときベンチ外の行は「選ぶ」（押すと登録ではなく入れ替えの相手を選ぶ。行の説明と合わせる。監査 2026-11-30）
  const mark = blocked ? '—' : swapWith ? '⇄' : isActive ? '外す' : picked ? '選択中' : canSwap ? '選ぶ' : '登録';
  return (
    <tr
      title={rowTitle({ isActive, isStarter, picked, canSwap, swapWith })}
      aria-pressed={isActive ? undefined : picked}
      data-roster-player={player.id}
      onClick={blocked ? undefined : onClick}
      // ⚠ キーボードでも選べるように（Tab で行へ移り Enter・スペースで押す。監査 2026-11-30。`aria-pressed` だけで操作できなかった）
      tabIndex={blocked ? undefined : 0}
      onKeyDown={blocked ? undefined : (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick?.();
        }
      }}
      className={`online-lineup-row solo-bench-row${blocked ? ' is-blocked' : ''}${picked ? ' is-selected' : ''}`}
    >
      <td className="online-lineup-poscell">
        <span className={`online-lineup-pos is-fixed ${posTone(player.position)}`}>{POS_NAMES[player.position] || '?'}</span>
      </td>
      <td><OverallBadge player={player} /></td>
      <td className="is-stat">{player.number ?? ''}</td>
      <td className="online-lineup-person">
        <span className="solo-bench-name">{player.name}</span>
        {isStarter && <small className="solo-bench-starter">先発</small>}
      </td>
      <td>{grade}</td>
      {columns.map((c, i) => (
        <td key={c.key} className={i === 0 ? 'is-sep' : ''}>{c.render(player)}</td>
      ))}
      <td className={`is-sep solo-bench-mark${blocked ? '' : isActive ? ' is-out' : ' is-in'}${swapWith && !blocked ? ' is-swap' : ''}`}>{mark}</td>
    </tr>
  );
};

// 投手と野手は能力の列が違うので、ひとつの表の中で見出しの行を分ける
const BenchSection = ({ label, columns, players, rowProps }) => {
  if (players.length === 0) return null;
  return (
    <>
      <tr className="online-lineup-group">
        <th colSpan={5}>{label}<small>{players.length}人</small></th>
        {columns.map((c, i) => (
          <th key={c.key} className={i === 0 ? 'is-sep' : ''} title={c.title}>{c.label}</th>
        ))}
        <th className="is-sep" />
      </tr>
      {players.map((p) => <BenchRow key={p.id} player={p} columns={columns} {...rowProps(p)} />)}
    </>
  );
};

const BenchTable = ({ title, count, note, players, rowProps, empty, testId }) => {
  const pitchers = players.filter((p) => p.position === 'pitcher');
  const fielders = players.filter((p) => p.position !== 'pitcher');
  return (
    <section className="online-card solo-bench-card" data-testid={testId}>
      <h2 className="solo-bench-title">{title}<small>{count}</small>{note}</h2>
      <div className="online-lineup-scroll solo-bench-scroll">
        <table className="online-lineup-table">
          <thead>
            <tr>
              <th className="online-lineup-poscell">守</th>
              <th title="総合の評価">総合</th>
              <th title="背番号">番</th>
              <th className="online-lineup-person">選手</th>
              <th>学年</th>
              <th className="is-sep" colSpan={5}>能力</th>
              <th className="is-sep" />
            </tr>
          </thead>
          <tbody>
            {players.length === 0 ? (
              <tr><td colSpan={11} className="online-muted">{empty}</td></tr>
            ) : (
              <>
                <BenchSection label="投手" columns={PITCHER_COLUMNS} players={pitchers} rowProps={rowProps} />
                <BenchSection label="野手" columns={FIELDER_COLUMNS} players={fielders} rowProps={rowProps} />
              </>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};

// --- ポジション別フッター統計 ---
const PosStats = ({ activePlayers }) => {
  const stats = [
    { label: '投手', count: activePlayers.filter(p => p.position === 'pitcher').length },
    { label: '捕手', count: activePlayers.filter(p => p.position === 'catcher').length },
    { label: '内野', count: activePlayers.filter(p => ['first','second','third','short'].includes(p.position)).length },
    { label: '外野', count: activePlayers.filter(p => ['left','center','right'].includes(p.position)).length },
  ];
  return (
    <div className="solo-bench-counts" aria-label="登録選手の内訳">
      {stats.map(({ label, count }) => (
        <div key={label}><span>{label}</span><b>{count}</b></div>
      ))}
    </div>
  );
};

// --- メイン RosterScreen ---
const RosterScreen = ({ seasonData, gameMode }) => {
  const [tick, setTick] = useState(0);
  const [activeTab, setActiveTab] = useState('roster');
  const [sortMode, setSortMode] = useState('position');
  // 満員のときに押したベンチ外の選手（続けて登録選手を押すと入れ替える。S11）
  const [pickedId, setPickedId] = useState(null);
  const refresh = () => setTick(v => v + 1);

  const userTeamName = seasonData?.userTeamName || Object.keys(TEAMS_DATA || {})[0];
  const team = TEAMS_DATA[userTeamName];

  if (!team) {
    return <div className="p-8 text-white">チームデータが見つかりません。</div>;
  }

  const isUniversityMode = gameMode === 'university';
  ensureTeamJerseyNumbers(team); // 背番号を（未設定なら）割り当て
  const players = team.players || [];
  const lineup = team.lineupSettings?.battingOrder || [];

  // isActive 未初期化なら自動選択、一部だけundefinedならfalse(ベンチ外)に正規化
  if (isUniversityMode && players.length > 0) {
    if (players.every(p => p.isActive === undefined)) {
      autoSelectActive(players);
    } else {
      players.forEach(p => { if (p.isActive === undefined) p.isActive = false; });
    }
  }

  const starterIds = new Set(
    lineup.filter(e => e.battingOrder >= 1 && e.battingOrder <= 9).map(e => e.playerId)
  );

  const activePlayers = isUniversityMode ? players.filter(p => p.isActive) : players;
  const inactivePlayers = isUniversityMode ? players.filter(p => !p.isActive) : [];
  const isFull = activePlayers.length >= ACTIVE_LIMIT;

  const picked = isFull ? inactivePlayers.find(p => p.id === pickedId) || null : null;

  const handleActivate = (player) => {
    if (isFull) {
      setPickedId(pickedId === player.id ? null : player.id);
      return;
    }
    player.isActive = true;
    setPickedId(null);
    refresh();
  };

  const handleDeactivate = (player) => {
    if (starterIds.has(player.id)) return;
    player.isActive = false;
    if (picked) picked.isActive = true;
    setPickedId(null);
    refresh();
  };

  // ベンチ外にした投手が先発ローテに残っていないか（S1。投手起用の表で警告が出る前に知らせる）
  const rotationIds = team.pitchingRotation?.starters || [];
  const leftInRotation = rotationIds
    .map((id, i) => ({ player: players.find(p => p.id === id), order: i + 1 }))
    .filter(({ player }) => player && player.isActive === false);
  const handleFillRotation = () => {
    writePitching(team, fillVacantStarters(pitchingFromTeam(team), players));
    refresh();
  };

  const handleAutoSelect = () => {
    autoSelectActive(players);
    players.filter(p => starterIds.has(p.id)).forEach(p => { p.isActive = true; });
    refresh();
  };

  const posRank = (p) => { const i = POS_ORDER.indexOf(p.position); return i < 0 ? POS_ORDER.length : i; };
  const sorted = (arr) => [...arr].sort((a, b) => {
    if (sortMode === 'year') return (b.universityYear || 0) - (a.universityYear || 0) || playerScore(b) - playerScore(a);
    if (sortMode === 'position') return posRank(a) - posRank(b) || playerScore(b) - playerScore(a);
    return playerScore(b) - playerScore(a);
  });

  // ⚠ `LineupSettingScreen` は自前で `ScreenShell` と見出しを持つ。
  //    ここで枠と H1 を重ねると余白が二重になり、見出しも2つ出る。
  if (!isUniversityMode) {
    return <LineupSettingScreen teamName={userTeamName} onBack={null} />;
  }

  return (
    <ScreenShell>
      {/* ⚠ ここは手書きの見出しだった（`text-white` / `text-gray-300`）。地色の上に
          直に載るので実測 **2.18:1 / 1.27:1** ——補足行はほぼ見えていなかった。
          共有の `ScreenHeader`（`text-ink` 6.53 / `text-ink-sub` 4.51）を使う。
          ⚠ 登録数のバッジも `bg-*-950/30` の半透明で、明るい地の上では薄まる。不透明に */}
      <ScreenHeader
        title="編成"
        sub={`大学野球 公式試合ベンチ登録枠：最大 ${ACTIVE_LIMIT} 名`}
        right={activeTab === 'roster' ? (
          <>
            <div className={`text-sm font-bold px-3 py-1 rounded border
              ${isFull ? 'border-red-500 text-red-300 bg-red-950' : 'border-green-600 text-green-300 bg-green-950'}`}>
              登録 {activePlayers.length} / {ACTIVE_LIMIT} 名
            </div>
            <button
              onClick={handleAutoSelect}
              className="btn-primary text-xs px-3 py-1.5 rounded transition-colors"
            >
              自動で選ぶ
            </button>
          </>
        ) : null}
      />

      {/* タブ切り替え（#14。ほかの一人用の画面と同じオンラインの丸い切り替え `SoloSegments.jsx`） */}
      <SegmentBar className="mb-4">
        <Segments
          label="編成の切り替え"
          value={activeTab}
          onChange={setActiveTab}
          items={[
            { id: 'roster', label: `ベンチ登録（${activePlayers.length}/${ACTIVE_LIMIT}）` },
            { id: 'lineup', label: '試合のオーダー' },
          ]}
        />
      </SegmentBar>

      {/* スタメン設定タブ */}
      {/* ⚠ 中の画面は見出しと枠を持つので embedded で外す（見出しが2つ・余白が二重になっていた）。
          タブの名前も中の「スタメン設定」と同じだったので「試合のオーダー」にした（中にスタメン・投手起用・守備分析） */}
      {activeTab === 'lineup' && (
        <LineupSettingScreen teamName={userTeamName} onBack={null} embedded />
      )}

      {/* ベンチ登録タブ */}
      {activeTab === 'roster' && (
        <div className="online online-desktop online-embed solo-bench">
          <div className="online-lineup-toolbar">
            <p className="online-lineup-help" aria-live="polite">
              {picked
                ? `${picked.name}を選択中：入れ替える登録選手を押してください。`
                : `行を押すと 登録 ↔ ベンチ外 が切り替わります。満員のときはベンチ外 → 登録選手の順に押すと入れ替え。「先発」の選手は変えられません。`}
            </p>
            <Segments
              label="並べ方"
              value={sortMode}
              onChange={setSortMode}
              items={[
                { id: 'position', label: '守備位置順' },
                { id: 'score', label: '能力順' },
                { id: 'year', label: '学年順' },
              ]}
            />
          </div>

          {leftInRotation.length > 0 && (
            <div className="solo-pitch-warning is-note" role="status" data-testid="roster-rotation-notice">
              <span>
                ベンチ外の投手が先発ローテに残っています：
                {leftInRotation.map(({ player, order }) => `${player.name}（${order}番手）`).join('・')}。
                試合では投げないので、ローテの枠が空きます。
              </span>
              <button type="button" className="online-primary" onClick={handleFillRotation}>
                空いた枠を自動で埋める
              </button>
            </div>
          )}

          <div className="solo-bench-split">
            <BenchTable
              title="登録選手"
              count={`${activePlayers.length}/${ACTIVE_LIMIT}`}
              note={isFull ? <span className="solo-bench-full">満員</span> : null}
              players={sorted(activePlayers)}
              empty="登録選手なし"
              testId="roster-active"
              rowProps={(p) => ({
                isActive: true,
                isStarter: starterIds.has(p.id),
                swapWith: picked?.name || null,
                onClick: () => handleDeactivate(p),
              })}
            />
            <BenchTable
              title="ベンチ外"
              count={`${inactivePlayers.length}名`}
              players={sorted(inactivePlayers)}
              empty={players.length <= ACTIVE_LIMIT ? '全員が登録済み' : 'ベンチ外なし'}
              testId="roster-inactive"
              rowProps={(p) => ({
                isActive: false,
                isStarter: false,
                picked: picked?.id === p.id,
                canSwap: isFull,
                onClick: () => handleActivate(p),
              })}
            />
          </div>

          <PosStats activePlayers={activePlayers} />
        </div>
      )}
    </ScreenShell>
  );
};

export default RosterScreen;
