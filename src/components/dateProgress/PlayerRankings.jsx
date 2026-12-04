// 日程画面の左列: 個人成績ランキング（打撃・投手の各部門の上位5人）。
// DateProgressScreen.jsx から切り出した。
import { TEAMS_DATA } from '../../teams-data.js';
import { SoloLeaders } from '../home/SoloHomeBoards.jsx';
import { Segments } from '../SoloSegments.jsx';
import { qualifiedPA, qualifiedOuts as qualifiedOutsFor, plateAppearances } from '../../season/seasonManager.js';
import { eraOf } from '../../utils/pitchingRates.js';

const PlayerRankings = ({ seasonData, standings, userTeamName, totalGames, isTwoLeague, league1Teams, league2Teams, leagueNamesList, rankingLeague, setRankingLeague }) => {
  const allPlayers = [];
  const seenIds = new Set();
  // standings（= 所属リーグの順位表）からチーム名セットを作成。
  // settings.teamNames は社会人/大学モードでは自チームのみのため standings を使う。
  const leagueTeamSet = new Set(standings.map(s => s.team));
  // spring/fall 両方あるときは springStandings も含める
  if (seasonData?.springStandings) {
    seasonData.springStandings.forEach(s => leagueTeamSet.add(s.team));
  }
  Object.entries(TEAMS_DATA || {}).forEach(([teamName, team]) => {
    if (!team?.players) return;
    if (leagueTeamSet.size > 0 && !leagueTeamSet.has(teamName)) return;
    if (isTwoLeague && rankingLeague === 'l1' && !league1Teams.includes(teamName)) return;
    if (isTwoLeague && rankingLeague === 'l2' && !league2Teams.includes(teamName)) return;
    team.players.forEach(p => {
      if (p.id != null && seenIds.has(p.id)) return;
      if (p.id != null) seenIds.add(p.id);
      allPlayers.push({ ...p, teamName });
    });
  });

  // 規定打席・規定投球回をシーズン進行度に比例して算出。
  // 式は seasonManager に一本化してある（タイトル判定と同じものを使うこと。
  // 別々に持っていた頃は「ランキング1位」と「◯◯王」が別人になっていた）
  const maxGamesPlayed = Math.max(...(standings.map(s => s.gamesPlayed || 0)), 1);
  const seasonProgress = Math.min(maxGamesPlayed / totalGames, 1);
  const qualifiedAB = qualifiedPA(totalGames, seasonProgress);
  const qualifiedOuts = qualifiedOutsFor(totalGames, seasonProgress);
  const qualifiedInnings = Math.floor(qualifiedOuts / 3);

  const battingQualified = allPlayers.filter(p => plateAppearances(p.seasonStats?.batting) >= qualifiedAB);
  const pitchingQualified = allPlayers.filter(p => (p.seasonStats?.pitching?.inningsPitched || 0) >= qualifiedOuts);

  // ⚠ 打数0（規定打席に届いても全部四死球・犠飛）は打率が NaN になり並びが乱れる（監査 2026-12-02）
  const avgRanking = [...battingQualified]
    .filter(p => (p.seasonStats.batting.atBats || 0) > 0)
    .map(p => ({ ...p, value: p.seasonStats.batting.hits / p.seasonStats.batting.atBats }))
    .sort((a, b) => b.value - a.value).slice(0, 5);

  const hrRanking = [...allPlayers]
    .filter(p => (p.seasonStats?.batting?.homeruns || 0) > 0)
    .map(p => ({ ...p, value: p.seasonStats.batting.homeruns }))
    .sort((a, b) => b.value - a.value).slice(0, 5);

  const rbiRanking = [...allPlayers]
    .filter(p => (p.seasonStats?.batting?.rbis || 0) > 0)
    .map(p => ({ ...p, value: p.seasonStats.batting.rbis }))
    .sort((a, b) => b.value - a.value).slice(0, 5);

  const eraRanking = [...pitchingQualified]
    .map(p => ({ ...p, value: eraOf(p.seasonStats.pitching) }))
    .sort((a, b) => a.value - b.value).slice(0, 5);

  const winRanking = [...allPlayers]
    .filter(p => (p.seasonStats?.pitching?.wins || 0) > 0)
    .map(p => ({ ...p, value: p.seasonStats.pitching.wins }))
    .sort((a, b) => b.value - a.value).slice(0, 5);

  const soRanking = [...allPlayers]
    .filter(p => (p.seasonStats?.pitching?.strikeouts || 0) > 0)
    .map(p => ({ ...p, value: p.seasonStats.pitching.strikeouts }))
    .sort((a, b) => b.value - a.value).slice(0, 5);

  const battingRankings = [
    { title: '打率', rows: avgRanking, format: v => v.toFixed(3).replace(/^0\./, '.') },
    { title: '本塁打', rows: hrRanking, format: v => v },
    { title: '打点', rows: rbiRanking, format: v => v },
  ];

  const pitchingRankings = [
    { title: '防御率', rows: eraRanking, format: v => v.toFixed(2) },
    { title: '勝利', rows: winRanking, format: v => v },
    { title: '奪三振', rows: soRanking, format: v => v },
  ];

  const hasAnyData = [...battingRankings, ...pitchingRankings].some(r => r.rows.length > 0);
  if (!hasAnyData && !isTwoLeague) return null;

  // ⚠ 見た目はオンラインのホームの個人成績ランキングと同じ（#14。`home/SoloHomeBoards.jsx`）
  return (
    <div className="online online-desktop online-embed mt-3">
      <SoloLeaders
        userTeamName={userTeamName}
        note={`規定打席${qualifiedAB} / 規定投球${qualifiedInnings}回`}
        empty={!hasAnyData}
        tabs={isTwoLeague ? (
          <Segments
            label="ランキングのリーグ"
            value={rankingLeague}
            onChange={setRankingLeague}
            items={[
              { id: 'all', label: '全体' },
              { id: 'l1', label: leagueNamesList[0] },
              { id: 'l2', label: leagueNamesList[1] },
            ]}
          />
        ) : null}
        sections={[
          { id: 'batting', label: '打撃部門', boxes: battingRankings },
          { id: 'pitching', label: '投手部門', boxes: pitchingRankings },
        ]}
      />
    </div>
  );
};

export default PlayerRankings;
