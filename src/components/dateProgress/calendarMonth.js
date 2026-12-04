// 日程画面のカレンダー: 見ている月のマス（試合・行事・大会の日）、月間戦績、マスに出す略称。
// DateProgressScreen.jsx から切り出したフック。読むだけ。
import { useMemo } from 'react';
import { getTeamAbbreviation } from '../../teams-data.js';
import { SEASON_PHASES, getCurrentPhase, getDaysInMonth, getPlayoffChampion } from '../../season/seasonManager.js';
import { getScheduleByDate } from '../../season/scheduleGenerator.js';
import { getTournamentDatesForCalendar, getNihonSenshukenDatesForCalendar, getRegionalTournamentDatesForCalendar } from '../../corporate/toshitaikou.js';
import { getUniversityTournamentDatesForCalendar } from '../../university/universityTournament.js';

export const DAY_NAMES = ['日', '月', '火', '水', '木', '金', '土'];

// ⚠ getDaysInMonth は seasonManager の export を使う（同じ式をここに書き直さないこと）
const getFirstDayOfWeek = (year, month) => new Date(year, month - 1, 1).getDay();

export function useCalendarMonth({ seasonData, selectedMonth, userTeamName, isCorporate, isUniversity }) {
  const year = seasonData.currentDate?.year || 2024;
  const daysInMonth = getDaysInMonth(year, selectedMonth);
  const firstDay = getFirstDayOfWeek(year, selectedMonth);

  const todayDow = new Date(seasonData.currentDate.year, seasonData.currentDate.month - 1, seasonData.currentDate.day).getDay();

  // トーナメント日程をカレンダー用に取得
  const tournamentCalendarDates = useMemo(() => {
    const allDates = [];
    if (seasonData.toshitaikou?.generated) {
      allDates.push(...getTournamentDatesForCalendar(seasonData.toshitaikou, userTeamName));
    }
    if (seasonData.nihonSenshuken?.generated) {
      allDates.push(...getNihonSenshukenDatesForCalendar(seasonData.nihonSenshuken, userTeamName));
    }
    if (seasonData.regionalTournament?.generated) {
      allDates.push(...getRegionalTournamentDatesForCalendar(seasonData.regionalTournament, userTeamName));
    }
    if (seasonData.clubSenshuken?.generated) {
      allDates.push(...getNihonSenshukenDatesForCalendar(seasonData.clubSenshuken, userTeamName, 'club_senshuken'));
    }
    if (seasonData.universityChampionship?.generated) {
      allDates.push(...getUniversityTournamentDatesForCalendar(seasonData.universityChampionship, userTeamName));
    }
    if (seasonData.meijiJingu?.generated) {
      allDates.push(...getUniversityTournamentDatesForCalendar(seasonData.meijiJingu, userTeamName));
    }
    const dateMap = {};
    allDates.forEach(d => {
      const key = `${d.date.month}-${d.date.day}`;
      if (!dateMap[key]) dateMap[key] = [];
      dateMap[key].push(d);
    });
    return dateMap;
  }, [seasonData.toshitaikou, seasonData.nihonSenshuken, seasonData.clubSenshuken, seasonData.regionalTournament, seasonData.universityChampionship, seasonData.meijiJingu, userTeamName]);

  const calendarCells = useMemo(() => {
    const cells = [];
    // ⚠ プレーオフの期間（10/10〜10/20）は日付で決まるが、シリーズが早く決着すると残りの日に試合は無い。
    //    以前は優勝が決まった後の日まで「プレーオフ」と出し続けていた（中止になった第3戦の日は自チームの試合日の色のまま）。
    //    決着後は試合のあった日だけに出す
    const playoffDecided = !isCorporate && !isUniversity && !!getPlayoffChampion(seasonData.schedule);
    for (let i = 0; i < firstDay; i++) cells.push({ day: null, games: [], eventLabel: null, tournamentEvents: [] });
    for (let day = 1; day <= daysInMonth; day++) {
      const dateObj = { year, month: selectedMonth, day };
      // 決着したシリーズの残りの試合（中止扱い）は、その日に試合が無いものとして数える
      const gamesOnDay = getScheduleByDate(seasonData.schedule, dateObj).filter(g => !g.result?.cancelled);
      const isToday = seasonData.currentDate.year === year && seasonData.currentDate.month === selectedMonth && seasonData.currentDate.day === day;
      const phaseOpts = isUniversity ? { universityMode: true } : undefined;
      const phase = getCurrentPhase(selectedMonth, day, phaseOpts, year);
      let eventLabel = null;
      if (selectedMonth === 11 && day === 30) eventLabel = 'シーズン終了';
      else if (isUniversity && selectedMonth === 11 && day === 29) eventLabel = 'セレクション';
      else if (isUniversity && selectedMonth === 8 && day >= 20 && day <= 31) eventLabel = '夏合宿';
      else if (phase === SEASON_PHASES.SPRING_CAMP) eventLabel = 'キャンプ';
      else if (phase === SEASON_PHASES.PLAYOFFS && !isCorporate && !(playoffDecided && gamesOnDay.length === 0)) eventLabel = 'プレーオフ';
      else if (!isCorporate && !isUniversity && selectedMonth === 10 && day === 21) eventLabel = 'グランドCS';
      else if (phase === SEASON_PHASES.DRAFT) eventLabel = 'ドラフト';
      else if (phase === SEASON_PHASES.CONTRACT) eventLabel = isCorporate ? '退団' : '契約更改';
      else if (phase === SEASON_PHASES.TRYOUT) eventLabel = isCorporate ? 'スカウト入団' : 'トライアウト';
      else if (phase === SEASON_PHASES.OFF_SEASON && !isCorporate) eventLabel = 'オフシーズン';
      const tKey = `${selectedMonth}-${day}`;
      const tournamentEvents = tournamentCalendarDates[tKey] || [];
      cells.push({ day, games: gamesOnDay, isToday, eventLabel, tournamentEvents });
    }
    return cells;
  }, [seasonData.schedule, seasonData.currentDate, year, selectedMonth, daysInMonth, firstDay, tournamentCalendarDates, isCorporate, isUniversity]);

  // 月間戦績を1回だけ計算（ヘッダーとサマリーの両方で使用）
  const monthlyStats = useMemo(() => {
    const monthGames = calendarCells
      .filter(c => c.day !== null)
      .flatMap(c => c.games)
      .filter(g => g.result && !g.result.cancelled && (g.home === userTeamName || g.away === userTeamName));
    if (monthGames.length === 0) return null;
    let wins = 0, losses = 0, draws = 0;
    const results = [];
    monthGames.forEach(g => {
      const isHome = g.home === userTeamName;
      const hw = g.result.homeScore > g.result.awayScore;
      const aw = g.result.awayScore > g.result.homeScore;
      const won = isHome ? hw : aw;
      const lost = isHome ? aw : hw;
      if (won) { wins++; results.push('win'); }
      else if (lost) { losses++; results.push('loss'); }
      else { draws++; results.push('draw'); }
    });
    // ⚠ 旧実装は `.toFixed(3).slice(2)` で、表示側が `(.{winRate})` と頭に点を付けていた。
    //    `"0.667" → "667"` の前提なので、**全勝の `"1.000"` が `"000"` に潰れて `.000` と出る**
    //    （1勝0敗と0勝1敗が同じ表示になり、勝率が真逆に読める）。野球の慣習どおり
    //    先頭の 0 だけを落とし、1.000 はそのまま出す
    const winRate = (wins + losses) > 0
      ? (wins / (wins + losses)).toFixed(3).replace(/^0/, '')
      : '---';
    return { wins, losses, draws, results, winRate };
  }, [calendarCells, userTeamName]);

  // カレンダーのマスに出すチームの名前。略称を、その月に出るチームの中で区別できる最短（2文字から）に縮める。
  // ⚠ マスは幅およそ100pxで、大学の略称（「早稲田大」「慶應義大」の4文字）を2つとスコアを並べると
  //   「早稲田大11-0東京」のように右が切れていた。正式な略称は「本日の対戦」と順位表に出る
  const calendarLabel = useMemo(() => {
    const abbr = new Map();
    calendarCells.forEach(c => c.games?.forEach(g => {
      for (const n of [g.home, g.away]) if (n && !abbr.has(n)) abbr.set(n, getTeamAbbreviation(n));
    }));
    const out = new Map();
    for (const [name, a] of abbr) {
      let label = a;
      for (let k = 2; k < a.length; k++) {
        const p = a.slice(0, k);
        if (![...abbr].some(([other, b]) => other !== name && b.slice(0, k) === p)) { label = p; break; }
      }
      out.set(name, label);
    }
    return out;
  }, [calendarCells]);

  return { year, todayDow, calendarCells, monthlyStats, calendarLabel };
}
