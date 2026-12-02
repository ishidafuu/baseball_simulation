import React, { useMemo, useState } from 'react';
import { TEAMS_DATA } from '../teams-data.js';
import { ScreenShell, ScreenHeader } from './GameUIComponents.jsx';
// ⚠ チーム戦力レーダーはこの画面から撤去した（下記）。`AbilityRadar` / `teamRadarAxes`
//    自体は試合前モーダルと選手詳細が使っているので消さないこと
import { ensureTeamJerseyNumbers } from '../utils/jerseyNumbers.js';
import PlayerDetailModal from './PlayerDetailModal.jsx';
import { CompactRoster, PlayerOpenContext } from '../online/PlayerPerformance.jsx';
import { Overview, Defense } from '../online/TeamAnalysis.jsx';
import { TeamLineupBody } from '../online/TeamLineup.jsx';
import { teamRatings } from '../online/teamRatings.js';
import { pitchingFromTeam, nextStarterIdOf, NO_ROLE } from './lineup/soloPitchingEdit.js';
import { SegmentBar, Segments } from './SoloSegments.jsx';
// ⚠ 成績の率（打率・防御率など）と「アベレージヒッター」などの札は、オンラインの名簿と
//    **同じ式**で出す（サーバーの `performanceLabels.mjs`。今季成績を読むだけで書き換えない）
import { performanceFor, comparisonFromPlayers } from '../../server/performanceLabels.mjs';
import '../online/online.css';
import { eraValue } from '../utils/pitchingRates.js';

// ============================================================
// 一人用のチーム情報（管理 → チーム情報）。
// **オンラインPC版の選手成績の表（`CompactRoster`）を流用**する。投手と野手を2つの表に
// 分けず1枚にし、打撃／投球の切り替え・成績と能力の区分のタブ・調子の顔・列の見出しで
// 並べ替え、をオンラインと同じにする（2026-11 いしだ「オンライン版のUIを1人用に流用」）。
// ⚠ オンラインの表は `view`（`roster` と `lineup`）を読むので、ここで球団から組み立てる。
//    `performance` はサーバーがビューに載せる項目なので、ここで同じ関数で作る。
// ⚠ 選手名を押すと一人用の選手詳細を開く（`onOpen`。オンラインの小窓は使わない）。
// ⚠ 見た目はオンラインの部品のクラスなので `.online.online-desktop.online-embed` の中に置く。
// ============================================================

const RECRUIT_TYPE_LABEL = {
  scouted: '推薦',
  selection: 'セレクション',
  // 自分のスカウトを通さずに決まった推薦入学（ほかの大学の新入生はみなこれ）。⚠ 「AI」は作る側の言葉なので出さない
  recommended: '推薦（自動）',
  general: '一般',
};

// チーム分析（オンライン PC の左メニュー「チーム分析」）と同じ切り替え（#14 の2段目）。
// ⚠ 年齢構成と通算成績は入れていない（年齢構成の3年後の見込みはサーバーが作る。一人用の通算は資料室）
const TABS = [
  { id: 'overview', label: 'チーム能力・成績' },
  { id: 'lineup', label: 'スタメン・投手陣' },
  { id: 'defense', label: '守備分析' },
  { id: 'players', label: '選手成績' },
];

/** 球団の起用をオンラインのビューの形に（サーバーの `projectLineup` と同じ形。投手の役割は投手起用の表と同じ読み方） */
function lineupOfTeam(team) {
  const { starters, roles } = pitchingFromTeam(team);
  // ⚠ 一人用だけの「役割なし」（`NO_ROLE`）は落とす（監査 2026-11-30）。オンラインの役割の表には無いので、
  //    そのまま渡すと投手陣の表（`TeamLineup.jsx` は救援の役割の順に行を作る）から消え、
  //    チーム能力値（`teamRatings` は役割の付いた投手を全部救援に数える）では救援の顔ぶれに入らない投手が数えられた
  const pitcherRoles = Object.fromEntries(Object.entries(roles).filter(([, role]) => role !== NO_ROLE));
  return {
    battingOrder: (team.lineupSettings?.battingOrder || []).filter((e) => e.position !== 'pitcher'),
    starters,
    pitcherRoles,
  };
}


/** 球団の今季のチーム成績（サーバーの `teamSeasonStats` の、試合の記録が無いときと同じ足し方） */
function teamStatsOf(players) {
  let hits = 0, atBats = 0, earnedRuns = 0, outs = 0, onBase = 0, onBaseDenom = 0, bases = 0;
  for (const p of players) {
    const b = p.seasonStats?.batting || {};
    const pi = p.seasonStats?.pitching || {};
    hits += b.hits || 0;
    atBats += b.atBats || 0;
    earnedRuns += pi.earnedRuns || 0;
    outs += pi.inningsPitched || 0;
    const free = (b.walks || 0) + (b.hitByPitch || 0);
    onBase += (b.hits || 0) + free;
    onBaseDenom += (b.atBats || 0) + free + (b.sacrificeFlies || 0);
    bases += (b.hits || 0) + (b.doubles || 0) + 2 * (b.triples || 0) + 3 * (b.homeruns || 0);
  }
  return {
    average: atBats > 0 ? hits / atBats : null,
    era: eraValue(earnedRuns, outs),
    obp: onBaseDenom > 0 ? onBase / onBaseDenom : null,
    slg: atBats > 0 ? bases / atBats : null,
  };
}

/** 球団からオンラインの表が読む形（`shown`）を作る */
function shownOfTeam(teamName, team, comparison) {
  return {
    teamName,
    roster: team.players.map((p) => ({ ...p, performance: performanceFor(p, comparison) })),
    lineup: lineupOfTeam(team),
    // ⚠ 次の先発はローテの今の番（`currentStarterIndex`。サーバーの `projection.mjs` と同じ読み方）。
    //    1番手を出すと、2巡目以降の守備図に次に投げない投手が出た（2026-11-29 監査）
    nextStarterId: nextStarterIdOf(team),
  };
}

/**
 * 一人用のリーグをオンラインのビューの形に（チーム能力値・チーム成績を部の中で比べる）。
 * 部は自分のリーグ（`settings.teamNames`。資料室の年のまとめと同じ）
 */
function leagueViewOf(userTeamName, leagueNames) {
  const teamStats = {};
  const ratings = {};
  for (const name of leagueNames) {
    const t = TEAMS_DATA[name];
    if (!t?.players) continue;
    teamStats[name] = teamStatsOf(t.players);
    ratings[name] = teamRatings(t.players, lineupOfTeam(t));
  }
  // ⚠ 順位表は載せない。新しい見た目（成績の札 S〜F が順位表の試合数を読む）はオンラインだけで、
  //    一人用には `LookProvider` が無く札は出ない（監査 2026-11-30 に確かめた）
  return { teamName: userTeamName, teamNames: leagueNames, teamStats, teamRatings: ratings };
}

const TeamInfoScreen = ({ gameMode, seasonData }) => {
  const isUniversity = gameMode === 'university';
  const teamNames = Object.keys(TEAMS_DATA || {});
  const userTeamName = seasonData?.userTeamName && TEAMS_DATA[seasonData.userTeamName] ? seasonData.userTeamName : teamNames[0];
  const leagueNames = (seasonData?.settings?.teamNames?.length ? seasonData.settings.teamNames : teamNames).filter((n) => TEAMS_DATA[n]);
  const [selectedTeam, setSelectedTeam] = useState(userTeamName || 'チームA');
  const [tab, setTab] = useState('overview');
  const [selectedPlayer, setSelectedPlayer] = useState(null);

  // ⚠ 全球団の成績の基準と部のチーム能力値は、描くたびに作り直さない（タブの切り替えでも全球団ぶん回っていた。
  //    監査 2026-11-30）。この画面を開いている間は日付が進まないので、球団と日付（`seasonData`）で作り直せば足りる。
  //    ⚠ 下の「チームデータがありません」の早期 return より前に置く（フックの呼び出し順）
  const comparison = useMemo(
    () => comparisonFromPlayers(teamNames.flatMap((name) => TEAMS_DATA[name]?.players || [])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [seasonData],
  );
  const leagueKey = leagueNames.includes(selectedTeam) ? leagueNames : [...leagueNames, selectedTeam];
  const league = useMemo(
    () => leagueViewOf(userTeamName, leagueKey),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [userTeamName, leagueKey.join('\u0000'), seasonData],
  );

  const team = TEAMS_DATA[selectedTeam];
  if (!team || !team.players) {
    return <div className="text-ink-sub text-center p-8">チームデータがありません</div>;
  }
  ensureTeamJerseyNumbers(team); // 背番号を（未設定なら）割り当て

  // 札（アベレージヒッターなど）は全球団の今季の平均と比べる（オンラインはリーグの平均。`comparison` は上で作る）
  const shown = shownOfTeam(selectedTeam, team, comparison);
  // 部の中で比べる（選んだ球団が部の外なら、その球団も足して比べる。`league` は上で作る）
  // ⚠ 表の行は `performance` を足した写しなので、元の選手で開く（詳細で書き換える項目がある）
  const openPlayer = (p) => setSelectedPlayer(team.players.find((x) => x.id === p.id) || p);
  // 大学は学年と入部の種類を名前の横に（以前の表の「出身校・入部」の列。出身校は印の説明に）
  const extraMark = isUniversity
    ? (player) => {
        const recruit = RECRUIT_TYPE_LABEL[player.recruitType];
        if (!player.universityYear && !recruit) return null;
        return (
          <small title={player.highSchool?.name ? `出身校: ${player.highSchool.name}` : undefined}>
            {[player.universityYear ? `${player.universityYear}年` : null, recruit].filter(Boolean).join('・')}
          </small>
        );
      }
    : undefined;
  const selector = (
    <span className="online-team-selector">
      <select
        aria-label="表示する球団"
        value={selectedTeam}
        onChange={(e) => {
          setSelectedTeam(e.target.value);
          setSelectedPlayer(null);
        }}
      >
        {teamNames.map((teamName) => (
          <option key={teamName} value={teamName}>
            {teamName}
          </option>
        ))}
      </select>
    </span>
  );

  return (
    <ScreenShell>
      {/* ⚠ かつてここに「総人数 / 投手 / 野手 ＋ チーム戦力レーダー」の全幅パネルがあったが
          **撤去した**。3つの数字は下の表の見出し（人数）と重複しており、
          大学・独立のチームでは実質それとレーダーだけで、1250×330px のパネルの大半が空白だった。
          ⚠ ただし**社会人チームだけはランクと注目度も持っていた**——これはこの画面に
          他に出る場所が無いので、見出しの右へ移して残す。数字と重複しているものだけ捨てる。
          ⚠ `teamRadarAxes` は消さないこと。試合前モーダル（相手チームの戦力）が使っている */}
      <ScreenHeader
        title="チーム"
        right={team?.corporateData ? (() => {
          const cd = team.corporateData;
          const rankColor = { S: 'text-yellow-400', A: 'text-blue-400', B: 'text-green-400', C: 'text-gray-300', D: 'text-gray-400' }[cd.rank] || 'text-gray-300';
          return (
            <div className="flex items-center gap-4 bg-surface-2 rounded-lg px-4 py-2">
              <div className="text-center">
                <div className="text-xs text-gray-300 leading-none">ランク</div>
                <div className={`text-xl font-black leading-tight ${rankColor}`}>{cd.rank}</div>
              </div>
              <div>
                <div className="text-xs text-gray-300 leading-none">注目度</div>
                <div className="flex items-center gap-2">
                  <div className="text-xl font-bold text-white leading-tight tabular-nums">{Math.round(cd.reputation)}</div>
                  <div className="w-16 bg-gray-700 rounded-full h-2">
                    <div className="h-full bg-gradient-to-r from-blue-500 to-cyan-400 rounded-full" style={{ width: `${cd.reputation}%` }} />
                  </div>
                </div>
              </div>
            </div>
          );
        })() : null}
      />

      {/* ⚠ 切り替えはオンラインのチーム分析と同じ並び（#14）。球団の選び直しは切り替えをまたいで保つ */}
      <SegmentBar className="mb-3">
        <Segments label="チームの切り替え" items={TABS} value={tab} onChange={setTab} />
        {/* `selector` 自体が .online-team-selector（二重に包まない。監査 2026-11-30） */}
        {tab !== 'players' && selector}
      </SegmentBar>

      <PlayerOpenContext.Provider value={openPlayer}>
        <div className="online online-desktop online-embed solo-team-analysis">
          {tab === 'overview' && <Overview view={league} shown={shown} setTab={() => {}} />}
          {tab === 'lineup' && (
            <section className="online-card online-team-lineup-card">
              <TeamLineupBody team={shown} own={selectedTeam === userTeamName} view={league} />
            </section>
          )}
          {tab === 'defense' && <Defense shown={{ ...shown, own: true }} />}
          {tab === 'players' && (
            <section className="online-card" data-testid="solo-team-roster">
              <CompactRoster
                key={selectedTeam}
                view={shown}
                desktop
                teamSelector={selector}
                onOpen={openPlayer}
                extraMark={extraMark}
              />
            </section>
          )}
        </div>
      </PlayerOpenContext.Provider>

      {selectedPlayer && <PlayerDetailModal player={selectedPlayer} onClose={() => setSelectedPlayer(null)} />}
    </ScreenShell>
  );
};

export default TeamInfoScreen;
