// 日程画面の右列の「ニュース＆状況」と「気になる所」の中身。
// DateProgressScreen.jsx から切り出した。どれも TEAMS_DATA と seasonData を読むだけ。
import { useMemo } from 'react';
import { TEAMS_DATA, getTeamAbbreviation } from '../../teams-data.js';
import { SCOUT_TARGETS } from '../../corporate/scoutingSystem.js';
import { formatInnings } from '../../utils/physics.js';
import { eraOf } from '../../utils/pitchingRates.js';
import { ACTIVE_LIMIT } from '../../university/activeRoster.js';
import { getStartingPitcher } from './gameInfo.js';

// トピック生成（試合結果が増えた時だけ再計算 = 試合のある日のみ更新）
export function buildLeagueTopics(seasonData, userTeamName) {
  const topics = [];
  const userLeagueTeamSet = new Set(seasonData?.settings?.teamNames || []);
  const allTeamNames = userLeagueTeamSet.size > 0
    ? Object.keys(TEAMS_DATA || {}).filter(tn => userLeagueTeamSet.has(tn))
    : Object.keys(TEAMS_DATA || {});
  // 社会人・大学モードはTEAMS_DATAに選手が入っている全チームを対象にする
  const allPlayersTeams = (seasonData?.settings?.corporateMode || seasonData?.settings?.universityMode)
    ? Object.keys(TEAMS_DATA || {})
    : allTeamNames;
  const allPlayers = [];
  allPlayersTeams.forEach(tn => {
    (TEAMS_DATA[tn]?.players || []).forEach(p => allPlayers.push({ ...p, teamName: tn }));
  });

  // 直前の試合結果からトピック生成
  // 社会人・大学モードはsettings.teamNamesが自チームのみのため、結果を広めに取る
  const recentCount = (seasonData?.settings?.corporateMode || seasonData?.settings?.universityMode)
    ? Math.min(40, (seasonData.results || []).length)
    : Math.max(allTeamNames.length, 1);
  // ⚠ `seasonData.results` の各試合は**平たい形**（`{home, away, homeScore, awayScore}`）。
  //    点が `result` の中にあるのは日程（`schedule`）の側だけ。`r.result` を読むと
  //    どの試合も素通りして、試合・連勝のトピックと自チームのレポートが一度も出なかった
  const recentResults = (seasonData.results || []).slice(-recentCount);
  recentResults.forEach(r => {
    if (r.homeScore == null) return;
    const hs = r.homeScore;
    const as = r.awayScore;
    const diff = Math.abs(hs - as);
    if (diff >= 8) {
      const winner = hs > as ? r.home : r.away;
      topics.push({ cat: 'game_blowout', icon: '💥', text: `${getTeamAbbreviation(winner)}が${diff}点差の大勝`, color: 'text-red-400' });
    }
    if (hs === 0 || as === 0) {
      const winner = hs > as ? r.home : r.away;
      topics.push({ cat: 'game_shutout', icon: '🛡️', text: `${getTeamAbbreviation(winner)}投手陣が完封勝利`, color: 'text-blue-400' });
    }
    if (hs > as && diff === 1) {
      topics.push({ cat: 'game_walkoff', icon: '🎉', text: `${getTeamAbbreviation(r.home)}がサヨナラ勝ち！`, color: 'text-yellow-400' });
    }
  });

  // 個人成績のマイルストーン
  allPlayers.forEach(p => {
    const bs = p.seasonStats?.batting;
    const ps = p.seasonStats?.pitching;
    const abbr = getTeamAbbreviation(p.teamName);
    if (bs?.atBats >= 30 && bs.hits / bs.atBats >= 0.350) {
      topics.push({ cat: 'bat_avg', icon: '🔥', text: `${abbr} ${p.name}が打率${(bs.hits / bs.atBats).toFixed(3)}と好調`, color: 'text-orange-400' });
    }
    const hr = bs?.homeruns || 0;
    if (hr > 0 && (hr === 10 || hr === 20 || hr === 30 || hr === 40 || hr === 50)) {
      topics.push({ cat: 'bat_hr', icon: '💣', text: `${abbr} ${p.name}が${hr}号到達`, color: 'text-pink-400', team: p.teamName });
    }
    const w = ps?.wins || 0;
    if (w > 0 && (w === 5 || w === 10 || w === 15 || w === 20)) {
      topics.push({ cat: 'pitch_wins', icon: '🏆', text: `${abbr} ${p.name}が${w}勝目`, color: 'text-yellow-400', team: p.teamName });
    }
    const so = ps?.strikeouts || 0;
    if (so > 0 && (so === 50 || so === 100 || so === 150 || so === 200)) {
      topics.push({ cat: 'pitch_k', icon: '🌀', text: `${abbr} ${p.name}が${so}奪三振達成`, color: 'text-purple-400', team: p.teamName });
    }
    if (p.age <= 22 && bs?.atBats >= 20 && bs.hits / bs.atBats >= 0.300) {
      topics.push({ cat: 'young', icon: '⭐', text: `${abbr} ${p.name}(${p.age}歳)にスカウトが熱視線`, color: 'text-cyan-400' });
    }
  });

  // 順位変動トピック
  const _standings = seasonData.standings || [];
  const userStandingData = _standings.find(s => s.team === userTeamName);
  if (userStandingData) {
    const ur = _standings.indexOf(userStandingData) + 1;
    if (ur === 1 && (userStandingData.wins || 0) >= 3) {
      topics.push({ cat: 'standings', icon: '👑', text: `${userTeamName}が首位をキープ`, color: 'text-yellow-300' });
    }
    if (ur <= 3 && _standings.length >= 2) {
      const first = _standings[0];
      const second = _standings[1];
      const gb = ((first.wins - second.wins) - (first.losses - second.losses)) / 2;
      if (gb <= 1.0 && gb > 0) {
        topics.push({ cat: 'standings', icon: '⚡', text: `首位${getTeamAbbreviation(first.team)}と2位${getTeamAbbreviation(second.team)}が${gb}ゲーム差の接戦`, color: 'text-red-300' });
      }
    }
  }

  // 試合結果からの追加トピック
  recentResults.forEach(r => {
    if (r.homeScore == null) return;
    const hs = r.homeScore;
    const as = r.awayScore;
    const total = hs + as;
    const diff = Math.abs(hs - as);
    if (total >= 15) {
      topics.push({ cat: 'game_slugfest', icon: '🎆', text: `${getTeamAbbreviation(r.home)}vs${getTeamAbbreviation(r.away)}は合計${total}点の乱打戦`, color: 'text-orange-300' });
    }
    if (total <= 2 && total > 0) {
      topics.push({ cat: 'game_pitching', icon: '🧊', text: `${getTeamAbbreviation(r.home)}vs${getTeamAbbreviation(r.away)}は${hs}-${as}の緊迫した投手戦`, color: 'text-blue-300' });
    }
    if (hs > as && diff >= 2 && diff <= 3 && hs >= 5) {
      topics.push({ cat: 'game_comeback', icon: '🔄', text: `${getTeamAbbreviation(r.home)}が終盤の粘りで逆転勝利`, color: 'text-green-400' });
    }
    if (hs === as) {
      topics.push({ cat: 'game_draw', icon: '🤝', text: `${getTeamAbbreviation(r.home)}vs${getTeamAbbreviation(r.away)}は${hs}-${as}の引き分け`, color: 'text-gray-300' });
    }
  });

  // チーム連勝・連敗
  allTeamNames.forEach(tn => {
    const abbr = getTeamAbbreviation(tn);
    const teamResults = (seasonData.results || []).filter(g => g.homeScore != null && (g.home === tn || g.away === tn));
    if (teamResults.length >= 5) {
      let streak = 0;
      let streakType = null;
      for (let i = teamResults.length - 1; i >= 0; i--) {
        const g = teamResults[i];
        const isHome = g.home === tn;
        const won = isHome ? g.homeScore > g.awayScore : g.awayScore > g.homeScore;
        const lost = isHome ? g.homeScore < g.awayScore : g.awayScore < g.homeScore;
        if (streakType === null) {
          streakType = won ? 'win' : lost ? 'loss' : null;
          if (!streakType) break;
          streak = 1;
        } else if ((streakType === 'win' && won) || (streakType === 'loss' && lost)) {
          streak++;
        } else {
          break;
        }
      }
      if (streakType === 'win' && streak >= 5) {
        topics.push({ cat: 'team_streak', icon: '🔥', text: `${abbr}が破竹の${streak}連勝中！`, color: 'text-red-400' });
      }
      if (streakType === 'loss' && streak >= 5) {
        topics.push({ cat: 'team_streak', icon: '📉', text: `${abbr}が${streak}連敗と苦しい展開`, color: 'text-gray-300' });
      }
    }
  });

  // 個人成績の追加トピック
  allPlayers.forEach(p => {
    const bs = p.seasonStats?.batting;
    const ps = p.seasonStats?.pitching;
    const abbr = getTeamAbbreviation(p.teamName);

    const rbi = bs?.rbis || 0;
    if (rbi > 0 && (rbi === 20 || rbi === 30 || rbi === 40 || rbi === 50 || rbi === 60 || rbi === 70 || rbi === 80)) {
      topics.push({ cat: 'bat_rbi', icon: '💪', text: `${abbr} ${p.name}が${rbi}打点到達`, color: 'text-orange-400', team: p.teamName });
    }
    const sb = bs?.stolenBases || 0;
    if (sb > 0 && (sb === 10 || sb === 20 || sb === 30 || sb === 40 || sb === 50)) {
      topics.push({ cat: 'bat_sb', icon: '💨', text: `${abbr} ${p.name}が${sb}盗塁到達、俊足が光る`, color: 'text-green-300', team: p.teamName });
    }
    if (bs?.atBats >= 50 && bs.hits / bs.atBats < 0.200) {
      topics.push({ cat: 'bat_slump', icon: '😰', text: `${abbr} ${p.name}が打率${(bs.hits / bs.atBats).toFixed(3)}と深刻な不振`, color: 'text-gray-300' });
    }
    if ((bs?.hits || 0) > 0 && ((bs.hits) === 50 || (bs.hits) === 100 || (bs.hits) === 150)) {
      topics.push({ cat: 'bat_hits', icon: '📊', text: `${abbr} ${p.name}がシーズン${bs.hits}安打到達`, color: 'text-blue-300', team: p.teamName });
    }
    if (bs?.atBats >= 30) {
      const pa = bs.atBats + (bs.walks || 0) + (bs.hitByPitch || 0);
      const obp = (bs.hits + (bs.walks || 0) + (bs.hitByPitch || 0)) / pa;
      if (obp >= 0.420) {
        topics.push({ cat: 'bat_obp', icon: '👁️', text: `${abbr} ${p.name}の出塁率${obp.toFixed(3)}は驚異的`, color: 'text-teal-400' });
      }
    }
    const bk = bs?.strikeouts || 0;
    if (bk > 0 && (bk === 50 || bk === 100 || bk === 150)) {
      topics.push({ cat: 'bat_k', icon: '🌬️', text: `${abbr} ${p.name}が${bk}三振到達、粗さが目立つ`, color: 'text-gray-300' });
    }

    // inningsPitched はアウト数で保存されている（3アウト=1イニング）
    // 30イニング = 90アウトが閾値
    if (ps && (ps.inningsPitched || 0) >= 90) {
      const era = eraOf(ps);
      if (era <= 1.99 && era >= 0) {
        topics.push({ cat: 'pitch_era', icon: '🎯', text: `${abbr} ${p.name}が防御率${era.toFixed(2)}と圧巻`, color: 'text-emerald-400' });
      }
      if (era >= 5.00 && ps.games >= 5) {
        topics.push({ cat: 'pitch_era', icon: '🚒', text: `${abbr} ${p.name}が防御率${era.toFixed(2)}と炎上中`, color: 'text-red-300' });
      }
    }
    const sv = ps?.saves || 0;
    if (sv > 0 && (sv === 5 || sv === 10 || sv === 15 || sv === 20 || sv === 25 || sv === 30)) {
      topics.push({ cat: 'pitch_save', icon: '🔒', text: `${abbr} ${p.name}が${sv}セーブ到達、守護神の仕事`, color: 'text-indigo-400', team: p.teamName });
    }
    const qs = ps?.qualityStarts || 0;
    if (qs > 0 && (qs === 5 || qs === 10 || qs === 15 || qs === 20)) {
      topics.push({ cat: 'pitch_qs', icon: '📐', text: `${abbr} ${p.name}がQS${qs}回到達、安定感抜群`, color: 'text-sky-400' });
    }

    if (p.age >= 35 && bs?.atBats >= 20 && bs.hits / bs.atBats >= 0.280) {
      topics.push({ cat: 'veteran', icon: '🫡', text: `${abbr} ${p.name}(${p.age}歳)、衰え知らずの活躍`, color: 'text-amber-400' });
    }
    const dbl = bs?.doubles || 0;
    if (dbl > 0 && (dbl === 10 || dbl === 20 || dbl === 30 || dbl === 40 || dbl === 50)) {
      topics.push({ cat: 'bat_2b', icon: '↗️', text: `${abbr} ${p.name}が${dbl}二塁打到達、広角打法が冴える`, color: 'text-lime-400', team: p.teamName });
    }

    if (bs?.atBats >= 10) {
      const recentGames = (seasonData.results || []).slice(-10);
      let recentHits = 0, recentAB = 0, recentHR = 0;
      recentGames.forEach(g => {
        if (!g.result || g.result.cancelled) return;
        const isHome = g.home === p.teamName;
        const lineup = isHome ? g.result.homeLineup : g.result.awayLineup;
        if (!lineup) return;
        const pStats = lineup?.find(l => l.name === p.name);
        if (pStats) {
          recentHits += pStats.hits || 0;
          recentAB += pStats.atBats || 0;
          recentHR += pStats.homeruns || 0;
        }
      });
      if (recentAB >= 10) {
        const recentAvg = recentHits / recentAB;
        if (recentAvg >= 0.400) {
          topics.push({ cat: 'bat_hot', icon: '🔥', text: `${abbr} ${p.name}が直近${recentAB}打数${recentHits}安打と絶好調！`, color: 'text-red-400' });
        }
        if (recentAB >= 12 && recentAvg < 0.100) {
          topics.push({ cat: 'bat_cold', icon: '❄️', text: `${abbr} ${p.name}が直近${recentAB}打数${recentHits}安打と当たりが止まらない`, color: 'text-blue-300' });
        }
        if (recentHR >= 3) {
          topics.push({ cat: 'bat_hr_streak', icon: '💥', text: `${abbr} ${p.name}が直近で${recentHR}本塁打の量産体制`, color: 'text-pink-400' });
        }
      }
    }

    if (p.abilities?.pitching?.velocity >= 150) {
      topics.push({ cat: 'pitch_velo', icon: '🚀', text: `${abbr} ${p.name}の剛速球${p.abilities.pitching.velocity}km/hにスタンドがどよめく`, color: 'text-red-300' });
    }
    if (p.abilities?.pitching?.velocity >= 140 && p.abilities?.pitching?.velocity < 150 && p.age <= 22) {
      topics.push({ cat: 'pitch_velo_young', icon: '⚡', text: `${abbr} ${p.name}(${p.age}歳)が最速${p.abilities.pitching.velocity}km/h、将来が楽しみ`, color: 'text-cyan-300' });
    }

    if (p.abilities?.fielding?.defense >= 85 && p.position !== 'pitcher') {
      const posNames = { catcher: '捕手', first: '一塁手', second: '二塁手', third: '三塁手', short: '遊撃手', left: '左翼手', center: '中堅手', right: '右翼手' };
      const posName = posNames[p.position] || p.position;
      topics.push({ cat: 'defense_scout', icon: '🧤', text: `${abbr} ${p.name}の${posName}守備にスカウトも高評価`, color: 'text-emerald-300' });
    }

    if (ps && (ps.games || 0) >= 25) {
      topics.push({ cat: 'pitch_ironman', icon: '💪', text: `${abbr} ${p.name}が${ps.games}試合登板、フル回転の活躍`, color: 'text-orange-300' });
    }

    const walks = bs?.walks || 0;
    if (walks > 0 && (walks === 20 || walks === 30 || walks === 40 || walks === 50)) {
      topics.push({ cat: 'bat_bb', icon: '👀', text: `${abbr} ${p.name}が${walks}四球到達、優れた選球眼`, color: 'text-teal-300', team: p.teamName });
    }

    if ((bs?.stolenBases || 0) >= 8 && bs?.atBats >= 30 && bs.hits / bs.atBats >= 0.300) {
      topics.push({ cat: 'bat_allround', icon: '🌟', text: `${abbr} ${p.name}が打率${(bs.hits / bs.atBats).toFixed(3)}・${bs.stolenBases}盗塁の万能ぶり`, color: 'text-yellow-300' });
    }

    // inningsPitched はアウト数（3アウト=1イニング）。20イニング = 60アウト
    if (ps && (ps.inningsPitched || 0) >= 60 && (ps.earnedRuns || 0) === 0) {
      topics.push({ cat: 'pitch_scoreless', icon: '✨', text: `${abbr} ${p.name}が${formatInnings(ps.inningsPitched)}無失点の快投`, color: 'text-amber-300' });
    }
  });

  // 順位争い追加トピック
  if (_standings.length >= 3) {
    const last = _standings[_standings.length - 1];
    const secondLast = _standings[_standings.length - 2];
    const lastGb = ((secondLast.wins - last.wins) - (secondLast.losses - last.losses)) / 2;
    if (lastGb <= 1.0 && lastGb >= 0 && (last.gamesPlayed || 0) >= 10) {
      topics.push({ cat: 'standings', icon: '🏳️', text: `${getTeamAbbreviation(last.team)}と${getTeamAbbreviation(secondLast.team)}が最下位争い`, color: 'text-gray-300' });
    }
    if (_standings.length >= 4) {
      const third = _standings[2];
      const fourth = _standings[3];
      const csGb = ((third.wins - fourth.wins) - (third.losses - fourth.losses)) / 2;
      if (csGb <= 1.5 && csGb >= 0 && (third.gamesPlayed || 0) >= 10) {
        topics.push({ cat: 'standings', icon: '🏁', text: `${getTeamAbbreviation(third.team)}と${getTeamAbbreviation(fourth.team)}がAクラス争い`, color: 'text-yellow-300' });
      }
    }
    if (_standings.length >= 2) {
      const first = _standings[0];
      const second = _standings[1];
      const topGb = ((first.wins - second.wins) - (first.losses - second.losses)) / 2;
      if (topGb >= 5 && (first.gamesPlayed || 0) >= 15) {
        topics.push({ cat: 'standings', icon: '🏇', text: `${getTeamAbbreviation(first.team)}が${topGb}ゲーム差で首位独走`, color: 'text-yellow-400' });
      }
    }
  }

  // チーム勝率トピック
  _standings.forEach(s => {
    const abbr = getTeamAbbreviation(s.team);
    if ((s.gamesPlayed || 0) >= 20 && (s.winRate || 0) >= 0.700) {
      topics.push({ cat: 'team_wr', icon: '🏆', text: `${abbr}が勝率${s.winRate.toFixed(3)}の驚異的ペース`, color: 'text-yellow-400' });
    }
    if ((s.gamesPlayed || 0) >= 20 && (s.winRate || 0) <= 0.300) {
      topics.push({ cat: 'team_wr', icon: '⛈️', text: `${abbr}が勝率${s.winRate.toFixed(3)}と苦しいシーズン`, color: 'text-gray-300' });
    }
  });

  // 重複排除 + 同一カテゴリ最大2件に制限
  const seen = new Set();
  const catCount = {};
  const catTeamSeen = {};
  const milestoneCats = new Set(['pitch_wins', 'pitch_save', 'bat_hr', 'bat_hits', 'bat_2b', 'pitch_k', 'bat_rbi', 'bat_sb', 'bat_bb']);
  const unique = topics.filter(t => {
    if (seen.has(t.text)) return false;
    seen.add(t.text);
    if (t.cat) {
      catCount[t.cat] = (catCount[t.cat] || 0) + 1;
      if (catCount[t.cat] > 2) return false;
      if (milestoneCats.has(t.cat) && t.team) {
        const teamKey = `${t.cat}_${t.team}`;
        if (catTeamSeen[teamKey]) return false;
        catTeamSeen[teamKey] = true;
      }
    }
    return true;
  });
  // シード値で安定シャッフル（結果数ベースでゲーム日ごとに変わる）
  const seed = (seasonData.results?.length || 0) * 31 + 7;
  const shuffled = unique.sort((a, b) => {
    const ha = (a.text.length * 17 + seed) % 97;
    const hb = (b.text.length * 17 + seed) % 97;
    return ha - hb;
  }).slice(0, 12);

  return shuffled;
}

// 自チーム専用レポート（監督・コーチ視点の状況報告）
export function buildTeamReport(seasonData, userTeamName) {
  const reports = [];
  const userTeam = TEAMS_DATA[userTeamName];
  if (!userTeam?.players) return reports;
  const players = userTeam.players;
  const results = seasonData.results || [];
  const teamGames = results.filter(g => g.homeScore != null && (g.home === userTeamName || g.away === userTeamName));
  if (teamGames.length < 3) return reports;

  // --- 直近5試合の傾向分析 ---
  const recent = teamGames.slice(-5);
  let rWins = 0, rLosses = 0, rScored = 0, rAllowed = 0;
  recent.forEach(g => {
    const isHome = g.home === userTeamName;
    const won = isHome ? g.homeScore > g.awayScore : g.awayScore > g.homeScore;
    const lost = isHome ? g.homeScore < g.awayScore : g.awayScore < g.homeScore;
    if (won) rWins++; else if (lost) rLosses++;
    rScored += isHome ? g.homeScore : g.awayScore;
    rAllowed += isHome ? g.awayScore : g.homeScore;
  });
  const avgScored = (rScored / recent.length).toFixed(1);
  const avgAllowed = (rAllowed / recent.length).toFixed(1);

  if (rWins >= 4) {
    reports.push({ icon: '🔥', text: `直近${recent.length}試合で${rWins}勝と絶好調。この勢いを維持したい。`, color: 'text-green-400' });
  } else if (rLosses >= 4) {
    reports.push({ icon: '⚠️', text: `直近${recent.length}試合で${rLosses}敗。何か手を打たないと順位が下がる一方だ。`, color: 'text-red-400' });
  } else if (rWins >= 3) {
    reports.push({ icon: '📈', text: `直近${recent.length}試合は${rWins}勝${rLosses}敗と上り調子。チームに勢いが出てきた。`, color: 'text-green-300' });
  } else if (rLosses >= 3) {
    reports.push({ icon: '📉', text: `直近${recent.length}試合は${rWins}勝${rLosses}敗。立て直しが急務だ。`, color: 'text-orange-400' });
  }

  if (parseFloat(avgScored) < 2.5 && teamGames.length >= 5) {
    reports.push({ icon: '🦗', text: `直近の平均得点${avgScored}。打線が湿りがちだ。打順の入れ替えも検討したい。`, color: 'text-orange-300' });
  }
  if (parseFloat(avgAllowed) >= 6 && teamGames.length >= 5) {
    reports.push({ icon: '🚒', text: `直近の平均失点${avgAllowed}。投手陣が打ち込まれている。起用法を見直す必要がある。`, color: 'text-red-300' });
  }

  // --- 好調・不調の野手 ---
  const fieldPlayers = players.filter(p => p.position !== 'pitcher');
  fieldPlayers.forEach(p => {
    const bs = p.seasonStats?.batting;
    if (!bs || bs.atBats < 15) return;
    const recentGameData = results.slice(-8);
    let rh = 0, rab = 0, rhr = 0;
    recentGameData.forEach(g => {
      if (!g.result || g.result.cancelled) return;
      const isHome = g.home === userTeamName;
      if (g.home !== userTeamName && g.away !== userTeamName) return;
      const lineup = isHome ? g.result.homeLineup : g.result.awayLineup;
      const ps = lineup?.find(l => l.name === p.name);
      if (ps) { rh += ps.hits || 0; rab += ps.atBats || 0; rhr += ps.homeruns || 0; }
    });
    if (rab >= 8) {
      const avg = rh / rab;
      if (avg >= 0.400) {
        reports.push({ icon: '🔥', text: `${p.name}が直近${rab}打数${rh}安打と打ちまくっている。クリーンナップでの起用が効果的だ。`, color: 'text-red-400' });
      } else if (avg <= 0.100 && rab >= 12) {
        reports.push({ icon: '❄️', text: `${p.name}が直近${rab}打数${rh}安打と深刻な不振。打順を下げるか、思い切って休ませることも必要かもしれない。`, color: 'text-blue-300' });
      }
      if (rhr >= 3) {
        reports.push({ icon: '💣', text: `${p.name}が直近で${rhr}本塁打と量産中。長打力が頼りになる。`, color: 'text-pink-400' });
      }
    }
  });

  // --- 投手陣の状況 ---
  const pitchers = players.filter(p => p.position === 'pitcher');
  pitchers.forEach(p => {
    const ps = p.seasonStats?.pitching;
    if (!ps || (ps.inningsPitched || 0) < 18) return; // 6イニング以上
    const era = eraOf(ps);
    if (era <= 2.00) {
      reports.push({ icon: '🎯', text: `${p.name}が防御率${era.toFixed(2)}と安定。エース格の働きをしている。`, color: 'text-emerald-400' });
    } else if (era >= 5.50 && ps.games >= 3) {
      reports.push({ icon: '😓', text: `${p.name}が防御率${era.toFixed(2)}と苦しんでいる。配置転換や登板間隔の調整を考えたい。`, color: 'text-red-300' });
    }
  });

  // --- 順位状況 ---
  const standings = seasonData.standings || [];
  const userIdx = standings.findIndex(s => s.team === userTeamName);
  if (userIdx >= 0 && standings[userIdx].gamesPlayed >= 5) {
    const rank = userIdx + 1;
    const total = standings.length;
    const us = standings[userIdx];
    if (rank === 1) {
      const second = standings[1];
      if (second) {
        const gb = ((us.wins - second.wins) - (us.losses - second.losses)) / 2;
        if (gb >= 3) {
          reports.push({ icon: '👑', text: `現在首位。2位に${gb}ゲーム差をつけている。この調子で突き放したい。`, color: 'text-yellow-400' });
        } else {
          reports.push({ icon: '⚡', text: `首位だが2位${getTeamAbbreviation(second.team)}とは${gb}ゲーム差。油断は禁物だ。`, color: 'text-yellow-300' });
        }
      }
    } else if (rank === total) {
      const above = standings[userIdx - 1];
      const gb = ((above.wins - us.wins) - (above.losses - us.losses)) / 2;
      reports.push({ icon: '🏳️', text: `現在最下位。${rank - 1}位${getTeamAbbreviation(above.team)}まで${gb}ゲーム差。巻き返しを図りたい。`, color: 'text-gray-300' });
    } else {
      const above = standings[userIdx - 1];
      const gb = ((above.wins - us.wins) - (above.losses - us.losses)) / 2;
      reports.push({ icon: '📊', text: `現在${rank}位。${rank - 1}位${getTeamAbbreviation(above.team)}まで${gb}ゲーム差。`, color: 'text-blue-300' });
    }
  }

  // --- チーム打撃成績の傾向 ---
  let totalHR = 0, totalSB = 0;
  fieldPlayers.forEach(p => {
    totalHR += p.seasonStats?.batting?.homeruns || 0;
    totalSB += p.seasonStats?.batting?.stolenBases || 0;
  });
  if (teamGames.length >= 10 && totalHR < teamGames.length * 0.3) {
    reports.push({ icon: '💤', text: `チーム本塁打が${totalHR}本と少ない。長打不足が課題だ。`, color: 'text-gray-300' });
  }
  if (teamGames.length >= 10 && totalSB >= teamGames.length * 1.2) {
    reports.push({ icon: '💨', text: `チーム盗塁${totalSB}個と機動力が武器になっている。足を活かした攻撃を続けたい。`, color: 'text-green-300' });
  }

  // --- 疲労蓄積の警告（疲労41以上で出場すると出場による変動が下がり、自然成長が早く衰える側へずれる。`getFatigueGrowthPenalty`） ---
  const fatigueWarnings = [];
  players.forEach(p => {
    const fatigue = p.fatigue || 0;
    if (fatigue >= 80) {
      fatigueWarnings.push({ name: p.name, fatigue, level: 'critical' });
    } else if (fatigue >= 60) {
      fatigueWarnings.push({ name: p.name, fatigue, level: 'danger' });
    } else if (fatigue >= 45) {
      fatigueWarnings.push({ name: p.name, fatigue, level: 'warning' });
    }
  });
  fatigueWarnings.sort((a, b) => b.fatigue - a.fatigue);

  if (fatigueWarnings.some(w => w.level === 'critical')) {
    const names = fatigueWarnings.filter(w => w.level === 'critical').map(w => w.name).join('、');
    reports.push({ icon: '🚨', text: `${names}の疲労が限界を超えている。出場させると自然成長が大きく下がる。`, color: 'text-red-500' });
  }
  if (fatigueWarnings.some(w => w.level === 'danger')) {
    const names = fatigueWarnings.filter(w => w.level === 'danger').map(w => w.name).join('、');
    reports.push({ icon: '⚠️', text: `${names}の疲労が蓄積している。出場ごとに自然成長が下がっている。`, color: 'text-orange-400' });
  }
  if (fatigueWarnings.some(w => w.level === 'warning')) {
    const names = fatigueWarnings.filter(w => w.level === 'warning').map(w => w.name).join('、');
    reports.push({ icon: '💤', text: `${names}の疲労が蓄積しつつある。もうすぐ出場で自然成長が下がる段に入る。`, color: 'text-yellow-400' });
  }

  return reports;
}

// チーム状況レポート＋スカウト通知＋リーグトピックを統合し、重要度順に上位6件を返す。
// 自チームに関わる/行動を促す情報を高く、話題性のみの情報を低く重み付けする。
const NEWS_LIMIT = 6;
export function buildNewsFeed(teamReport, scoutReportNotifications, cachedTopics) {
  const items = [];
  // 自チームレポート（監督視点・行動可能）— アイコンで重要度を判定
  const REPORT_PRI = {
    '🚨': 96, '⚠️': 82, '🚒': 74, '📉': 73, '😓': 72, '🦗': 71, '❄️': 70,
    '👑': 68, '⚡': 66, '🏳️': 64, '🎯': 62, '🔥': 61, '📊': 60, '💣': 58,
    '📈': 56, '💨': 52, '💤': 50, '💧': 48,
  };
  teamReport.forEach(r => items.push({ ...r, src: 'report', pri: REPORT_PRI[r.icon] ?? 60 }));
  // スカウト帰還・調査完了（自チーム関連）
  scoutReportNotifications.slice(0, 3).forEach(m => items.push({
    src: 'scout', pri: 63, icon: '🔍', color: 'text-cyan-300',
    text: m.type === 'investigation'
      ? `${m.targetPlayerName}の${(m._revealedAbilities || []).join('・') || '能力'}を調査完了（${m.staffName}）`
      : `${m.staffName}が${SCOUT_TARGETS[m.target]?.label || m.target}から帰還 — ${m.results?.length || 0}名の候補選手を発見`,
  }));
  // リーグの話題（自チーム順位が最優先、次いでマイルストーン、試合トピック）
  const TOPIC_PRI = {
    standings: 59, bat_hr: 42, pitch_wins: 42, pitch_k: 40, young: 40, bat_avg: 38,
    game_walkoff: 34, team_wr: 32, game_shutout: 32, game_blowout: 30,
  };
  cachedTopics.forEach(t => items.push({ ...t, src: 'topic', pri: TOPIC_PRI[t.cat] ?? 30 }));
  // 重要度降順（同点は report > scout > topic の順で自チーム寄りを優先）
  const srcRank = { report: 0, scout: 1, topic: 2 };
  items.sort((a, b) => (b.pri - a.pri) || (srcRank[a.src] - srcRank[b.src]));
  return items.slice(0, NEWS_LIMIT);
}

// 「気になる所」（UI点検 S10。オンラインのスマホ版の編成にある知らせと同じ役目）。
// 次の試合の前に手を打てること（疲れた先発・スタメンの疲労・ベンチ登録の空き）だけを出す。読むだけ
export function buildAttentionNotes(userTeamName, nextUserGame, isUniversity) {
  const notes = [];
  const team = TEAMS_DATA[userTeamName];
  if (!team?.players) return notes;
  const byId = new Map(team.players.map(p => [p.id, p]));
  // 次の先発（日程画面の予告先発と同じ引き方）
  const starter = nextUserGame ? getStartingPitcher(userTeamName) : null;
  if (starter && (starter.fatigue || 0) >= 45) {
    notes.push({ level: starter.fatigue >= 60 ? 'danger' : 'warning',
      text: `次の先発の${starter.name}は疲労${Math.round(starter.fatigue)}。投手起用で替えられます` });
  }
  // ほかの先発（ローテーション）で疲れの高い人
  const starterIds = team.pitchingRotation?.starters || [];
  const tiredStarters = starterIds.map(id => byId.get(id))
    .filter(p => p && p !== starter && (p.fatigue || 0) >= 60);
  if (tiredStarters.length > 0) {
    notes.push({ level: 'warning',
      text: `先発の${tiredStarters.map(p => `${p.name}（${Math.round(p.fatigue)}）`).join('、')}の疲労が高い` });
  }
  // スタメン（打順）の野手
  const lineup = (team.lineupSettings?.battingOrder || [])
    .filter(e => e && e.playerId != null && e.position !== 'pitcher')
    .map(e => byId.get(e.playerId)).filter(Boolean);
  const tiredBatters = lineup.filter(p => (p.fatigue || 0) >= 60);
  if (tiredBatters.length > 0) {
    notes.push({ level: 'warning',
      text: `スタメンの${tiredBatters.map(p => `${p.name}（${Math.round(p.fatigue)}）`).join('、')}の疲労が高い` });
  }
  // ベンチ登録（大学だけ。登録枠は編成のベンチ登録と同じ）
  if (isUniversity) {
    const registered = team.players.filter(p => p.isActive).length;
    const offBench = lineup.filter(p => !p.isActive);
    if (offBench.length > 0) {
      notes.push({ level: 'danger', text: `スタメンの${offBench.map(p => p.name).join('、')}がベンチ登録に入っていません` });
    }
    if (registered < ACTIVE_LIMIT && team.players.length > registered) {
      notes.push({ level: 'info', text: `ベンチ登録に空きがあります（${registered}/${ACTIVE_LIMIT}名）` });
    }
  }
  return notes;
}

// 4つとも元の画面と同じ依存で作り直す（結果が増えた日・日付が変わった日だけ）
export function useNewsFeed({ seasonData, userTeamName, scoutReportNotifications, nextUserGame, isUniversity }) {
  const cachedTopics = useMemo(() => buildLeagueTopics(seasonData, userTeamName),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [seasonData.results?.length, seasonData.standings, seasonData.currentDate?.month, seasonData.currentDate?.day]);
  const teamReport = useMemo(() => buildTeamReport(seasonData, userTeamName),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [seasonData.results?.length, seasonData.standings, seasonData.currentDate?.month, seasonData.currentDate?.day]);
  const newsFeed = useMemo(() => buildNewsFeed(teamReport, scoutReportNotifications, cachedTopics),
    [teamReport, scoutReportNotifications, cachedTopics]);
  const attentionNotes = useMemo(() => buildAttentionNotes(userTeamName, nextUserGame, isUniversity),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [userTeamName, nextUserGame, seasonData.results?.length, seasonData.currentDate?.day, isUniversity]);
  return { newsFeed, attentionNotes };
}
