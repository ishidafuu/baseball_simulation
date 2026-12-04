// ============================================================
// 編成会議（スタッフの調べ）。いしだ 2026-12-02「能力が低いチームで勝つのは難しいが、裏で別の作戦を
// 回して『こっちのほうがよかった』とか、補強のためのトレード調査を勝手にしてくれるとか、とっかかりがほしい」。
//
// 人の球団ごとに、公式戦の `STAFF_REPORT_EVERY` 試合ごとに2つを調べて `league.staffReports` に残す:
//   1. もしもの作戦 … 自球団を写しに差し替え、同じ部の相手と同じ乱数で「いまの作戦」と「方針を1つだけ
//      替えた作戦」を `WHATIF_GAMES` 試合ずつ戦わせ、1試合の得失点差の差を**今季ぶん積み上げる**。
//      1試合ごとの結果はぶれるので、誤差の幅（差の標準誤差の2倍）も残し、画面は幅より小さい差を
//      「まだはっきりしない」と書く（ぶれを「こっちのほうがよかった」と言わない）。
//   2. トレード調査 … CPU球団の中から、**CPUが今の名簿で受ける**（サーバーの判断そのもの。
//      `cpuDecisionFor`）交換のうち、自球団の戦力（`squadStrength`）がいちばん上がるものを3つまで。
//      画面の「この形で提案する」はふつうの提案（`tradeOffer`）を送るだけで、決まりは何も変えない。
// ⚠ **決まり・能力・試合の計算は変えない**（いしだ 2026-12-02「ルールを変えるのはやめたほうがいい」）。
//    調べるだけで、本物の試合・成績・疲労・順位・乱数には何も残さない（練習試合 `playExhibition` と同じく
//    写しで戦い、乱数は `withSeededRandom` で包む）。
// ⚠ 重さ: 1試合およそ10ms。1回の調べは (方針の選び方9通り＋いまの作戦) × `WHATIF_GAMES` 試合 ≒ 3秒と、
//    トレード調査 ≒ 0.6秒（人の球団1つあたり。2026-12-02 の実測）。`STAFF_REPORT_EVERY` 試合に1回だけ。
// ⚠ 保存は小さく（1球団 2KB ほど）。選手は id と名前・守備位置だけ。
// ============================================================
import { TEAMS_DATA } from '../src/teams-data.js';
import { autoSimulateGame } from '../src/game/autoSimulation.js';
import { withSeededRandom, hashSeed } from '../src/game/rng.js';
import { STRATEGY_FIELDS, STRATEGY_DEFAULTS } from '../src/online/tactics.js';
import { assertTradeAllowed } from '../src/online/trades.js';
import { squadStrength, STRENGTH_GAP_LIMIT } from '../src/online/tradeSearch.js';
import { POS_FULL } from '../src/online/api.js';
import { prepareDailyLineup } from './dailyLineup.mjs';
import { applyStaffTactics } from './coachEngine.mjs';

/** 何試合ごとに調べ直すか（自球団の公式戦の試合数で数える） */
export const STAFF_REPORT_EVERY = 8;
/** 1回の調べで、作戦1通りあたりに戦わせる試合数 */
export const WHATIF_GAMES = 30;
/**
 * 1日に調べる球団の数の上限（監査 2026-12-02）。人の球団は試合数がほぼそろっているので、区切りと開幕日に
 * 全員の番が同じ日に来て、人が8球団なら1日の進行に約30秒足されていた（関数の上限は300秒、3回打ち切られると
 * リーグが止まる）。番が来た球団のうち、古い調べの球団から2つまで。残りは次の日へ回す（区切りの8試合のうちに一巡する）
 */
export const STAFF_REPORTS_PER_DAY = 2;
/** トレード調査で出す案の数 */
export const TRADE_IDEAS = 3;
/** トレード調査: 2人で1人の交換に使う、抜けても戦力があまり落ちない選手の人数 */
const PAIR_POOL = 8;
/** トレード調査: CPUに判断させる回数の上限（重さの歯止め） */
const MAX_DECISIONS = 120;
/** トレード調査: 自球団の戦力がこれ以上上がる交換だけ */
const MIN_GAIN = 1;

const gamesOf = (s) => (s ? (s.wins || 0) + (s.losses || 0) + (s.draws || 0) : 0);
const round1 = (v) => Math.round(v * 10) / 10;
const round2 = (v) => Math.round(v * 100) / 100;

/** 同じ部の球団（部分けが無ければ全球団）。自球団は除く */
function rivalsOf(league, teamName) {
  const names = league.season?.settings?.teamNames || [];
  const tier = (league.teams || []).find((t) => t.name === teamName)?.league;
  const same = tier
    ? names.filter((n) => (league.teams || []).find((t) => t.name === n)?.league === tier)
    : names;
  return same.filter((n) => n !== teamName && TEAMS_DATA[n]);
}

/**
 * 写しで1試合（`playExhibition` と同じ形）。`mod` は自球団の写しの作戦を差し替える。
 * @returns 自球団から見た得失点差と勝ち（勝ち1・負け0・引き分け0.5）
 */
function shadowGame(league, me, rival, homeMe, seed, mod) {
  const home = homeMe ? me : rival;
  const away = homeMe ? rival : me;
  const saved = { [home]: TEAMS_DATA[home], [away]: TEAMS_DATA[away] };
  TEAMS_DATA[home] = structuredClone(saved[home]);
  TEAMS_DATA[away] = structuredClone(saved[away]);
  const log = console.log;
  console.log = () => {};
  try {
    for (const name of [home, away]) {
      prepareDailyLineup(TEAMS_DATA[name], name, { label: name });
      applyStaffTactics(league, name, TEAMS_DATA[name]);
    }
    mod(TEAMS_DATA[me]);
    const r = withSeededRandom(seed, () => autoSimulateGame(home, away, false, null, null));
    const mine = homeMe ? r.homeScore : r.awayScore;
    const theirs = homeMe ? r.awayScore : r.homeScore;
    return { diff: mine - theirs, win: mine > theirs ? 1 : mine < theirs ? 0 : 0.5 };
  } finally {
    console.log = log;
    TEAMS_DATA[home] = saved[home];
    TEAMS_DATA[away] = saved[away];
  }
}

/** いまの作戦（指導者に任せていれば指導者の作戦）の方針4つ */
function currentStrategy(league, teamName) {
  const copy = structuredClone(TEAMS_DATA[teamName]);
  applyStaffTactics(league, teamName, copy);
  return { ...STRATEGY_DEFAULTS, ...(copy.strategy || {}) };
}

/**
 * もしもの作戦を1回ぶん調べ、前の積み上げ（`prev`）に足して返す。
 * 方針（打撃・投球・走塁・守備）ごとに、いまの選び方と替えた選び方の差を積む。
 * いまの選び方が前と違う方針は積み上げを捨てて数え直す（比べる元が変わったため）。
 */
export function runWhatIf(league, teamName, prev, round) {
  const rivals = rivalsOf(league, teamName);
  if (!rivals.length) return prev || null;
  const base = currentStrategy(league, teamName);
  const year = league.season?.year;
  const seedOf = (i) => hashSeed(`${league.seed}:whatif:${year}:${teamName}:${round}:${i}`);
  const play = (mod) =>
    Array.from({ length: WHATIF_GAMES }, (_, i) =>
      shadowGame(league, teamName, rivals[i % rivals.length], i % 2 === 0, seedOf(i), mod),
    );
  const baseline = play(() => {});
  const fields = {};
  for (const [key, [, options]] of Object.entries(STRATEGY_FIELDS)) {
    const old = prev?.year === year && prev.fields?.[key]?.base === base[key] ? prev.fields[key] : null;
    const rows = {};
    for (const value of Object.keys(options)) {
      if (value === base[key]) continue;
      const alt = play((team) => {
        team.strategy = { ...(team.strategy || {}), [key]: value };
      });
      const was = old?.rows?.[value] || { n: 0, sum: 0, sq: 0, win: 0 };
      const row = { ...was };
      alt.forEach((g, i) => {
        const d = g.diff - baseline[i].diff;
        row.n += 1;
        row.sum += d;
        row.sq += d * d;
        row.win += g.win - baseline[i].win;
      });
      rows[value] = { n: row.n, sum: round2(row.sum), sq: round2(row.sq), win: round2(row.win) };
    }
    fields[key] = { base: base[key], rows };
  }
  return { year, fields };
}

/**
 * 積み上げから、方針ごとの「いちばん良さそうな替え方」の行（画面用）。
 * `clear` は差が誤差の幅（差の標準誤差の2倍）を超えたか。
 */
export function whatIfRows(whatIf) {
  if (!whatIf?.fields) return [];
  const out = [];
  for (const [key, [label, options]] of Object.entries(STRATEGY_FIELDS)) {
    const f = whatIf.fields[key];
    if (!f) continue;
    const rows = Object.entries(f.rows || {})
      .filter(([, r]) => r.n > 0)
      .map(([value, r]) => {
        const mean = r.sum / r.n;
        const variance = Math.max(0, r.sq / r.n - mean * mean);
        const margin = 2 * Math.sqrt(variance / r.n);
        return {
          value,
          label: options[value] || value,
          games: r.n,
          diff: round2(mean),
          margin: round2(margin),
          // 120試合あたりの勝ち数の差（勝ち1・負け0の差の平均 × 120）
          wins: round1((r.win / r.n) * 120),
          clear: Math.abs(mean) > margin && margin > 0,
        };
      })
      .sort((a, b) => b.diff - a.diff);
    if (!rows.length) continue;
    const current = options[f.base] || f.base;
    out.push({ key, label, current, best: rows[0], others: rows.slice(1), text: whatIfText(label, current, rows) });
  }
  return out;
}

const signed = (v, digits = 2) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(digits)}`;

/**
 * もしもの作戦の1行の文（PC・スマホWeb・アプリは並べるだけ）。
 * ⚠ 誤差の幅より小さい差を「良かった」と言わない（1試合ごとの結果のぶれが大きいため）。
 */
export function whatIfText(label, current, rows) {
  const best = rows[0];
  const games = Math.max(...rows.map((r) => r.games));
  if (best.diff > 0 && best.clear)
    return `${label}を「${best.label}」にすると、1試合の得失点差が${signed(best.diff)}（120試合で約${signed(best.wins, 0)}勝）。試した${best.games}試合で、ぶれ（±${best.margin.toFixed(2)}）より大きな差です。`;
  if (best.diff > 0)
    return `${label}は「${best.label}」が得失点差${signed(best.diff)}でいちばん良さそうですが、ぶれ（±${best.margin.toFixed(2)}）の中で、まだはっきりしません（試した${best.games}試合）。`;
  if (rows.every((r) => r.clear))
    return `${label}はいまの「${current}」がいちばんです。ほかの選び方は、試した${games}試合ではっきり得失点差が下がりました。`;
  return `${label}はいまの「${current}」のままでよさそうです。ほかの選び方は得失点差が上がりませんでした（試した${games}試合）。`;
}

/** トレード案の1行の文 */
export function tradeIdeaText(t, label) {
  const who = (list) => list.map((p) => `${p.name}（${POS_FULL[p.position] || p.position}）`).join('・');
  return `${label}へ${who(t.give)}を出して、${who(t.get)}をもらう。戦力はこちら${signed(t.gain, 1)}・相手${signed(t.partnerGain, 1)}。`;
}

/**
 * トレード調査。CPUが今の名簿で受ける交換のうち、自球団の戦力がいちばん上がるものを `TRADE_IDEAS` まで。
 * @param decide `(fromTeam, to, offerIds, wantIds) => { action }`（`cpuDecisionFor`。循環を避けて渡してもらう）
 */
export function tradeIdeas(league, teamName, decide) {
  const mine = TEAMS_DATA[teamName]?.players || [];
  if (!mine.length) return [];
  const humans = new Set((league.members || []).map((m) => m.teamName));
  const base = squadStrength(mine);
  const drops = mine
    .map((p) => ({ p, drop: base - squadStrength(mine.filter((q) => q.id !== p.id)) }))
    .sort((a, b) => a.drop - b.drop || a.p.id - b.p.id);
  const cheap = drops.slice(0, PAIR_POOL).map((x) => x.p);
  const offers = mine.filter((p) => p.isActive !== false).map((p) => [p]);
  for (let i = 0; i < cheap.length; i++)
    for (let j = i + 1; j < cheap.length; j++) offers.push([cheap[i], cheap[j]]);
  const candidates = [];
  for (const to of league.season?.settings?.teamNames || []) {
    if (to === teamName || humans.has(to) || !TEAMS_DATA[to]) continue;
    const theirs = TEAMS_DATA[to].players || [];
    const theirBase = squadStrength(theirs);
    for (const want of theirs) {
      if (want.isActive === false) continue;
      for (const offer of offers) {
        const gain = squadStrength([...mine.filter((p) => !offer.includes(p)), want]) - base;
        if (gain < MIN_GAIN) continue;
        const partnerGain = squadStrength([...theirs.filter((p) => p !== want), ...offer]) - theirBase;
        // ⚠ CPUが「そちらばかり強くなる」と断る線（判断と同じ線。ここで先に落として判断の回数を減らす）
        if (gain - partnerGain > STRENGTH_GAP_LIMIT) continue;
        candidates.push({ to, offer, want, gain, partnerGain });
      }
    }
  }
  candidates.sort((a, b) => b.gain - a.gain || b.partnerGain - a.partnerGain || a.want.id - b.want.id);
  const picked = [];
  const usedWant = new Set();
  const usedGive = new Set();
  let asked = 0;
  for (const c of candidates) {
    if (picked.length >= TRADE_IDEAS || asked >= MAX_DECISIONS) break;
    // 同じ選手をもらう案・同じ選手を出す案を並べない（どれか1つしか成り立たない）
    if (usedWant.has(c.want.id) || c.offer.some((p) => usedGive.has(p.id))) continue;
    const offerIds = c.offer.map((p) => p.id);
    try {
      assertTradeAllowed(TEAMS_DATA[teamName], TEAMS_DATA[c.to], offerIds, [c.want.id]);
    } catch {
      continue;
    }
    asked++;
    if (decide(TEAMS_DATA[teamName], c.to, offerIds, [c.want.id])?.action !== 'accept') continue;
    usedWant.add(c.want.id);
    for (const p of c.offer) usedGive.add(p.id);
    const brief = (p) => ({ id: p.id, name: p.name, position: p.position });
    picked.push({
      to: c.to,
      give: c.offer.map(brief),
      get: [brief(c.want)],
      gain: round1(c.gain),
      partnerGain: round1(c.partnerGain),
    });
  }
  return picked;
}

/** 調べ直す番か（公式戦の間・自球団の試合数が `STAFF_REPORT_EVERY` の区切りを越えた・まだ無い） */
export function staffReportDue(league, teamName, report) {
  const games = gamesOf((league.season?.standings || []).find((s) => s.team === teamName));
  const round = Math.floor(games / STAFF_REPORT_EVERY);
  if (!report || report.year !== league.season?.year) return { round };
  return report.round === round ? null : { round };
}

/**
 * 人の球団の編成会議を、番が来た球団だけ作り直す（定期進行の最後。世界は読み込み済み）。
 * @param open 公式戦の間か（`freeAgentWindowOpen`）
 * @param decide CPUの判断（`cpuDecisionFor` を包んだもの）
 */
export function refreshStaffReports(league, now, { open, decide }) {
  if (!open) return;
  const reports = (league.staffReports ||= {});
  // 番が来た球団（初期メンバーを待っている球団は名簿が置き換わるので調べない）。
  // 古い調べ（無い・前の年・区切りの小さい）から `STAFF_REPORTS_PER_DAY` まで。並びは参加の順で決まる
  const staleness = (r) => (!r || r.year !== league.season?.year ? -1 : r.round);
  const dueList = (league.members || [])
    .filter((member) => !member.packSeed && TEAMS_DATA[member.teamName])
    .map((member, order) => ({ name: member.teamName, order, due: staffReportDue(league, member.teamName, reports[member.teamName]) }))
    .filter((d) => d.due)
    .sort((a, b) => staleness(reports[a.name]) - staleness(reports[b.name]) || a.order - b.order)
    .slice(0, STAFF_REPORTS_PER_DAY);
  for (const { name, due } of dueList) {
    const prev = reports[name];
    let whatIf = prev?.whatIf || null;
    try {
      whatIf = runWhatIf(league, name, prev?.year === league.season.year ? prev.whatIf : null, due.round);
    } catch {
      // 先発が組めない日などは前の積み上げのまま（調べは試合を止めない）
    }
    let trades = [];
    try {
      trades = tradeIdeas(league, name, decide);
    } catch {
      trades = [];
    }
    reports[name] = {
      year: league.season.year,
      round: due.round,
      games: gamesOf((league.season?.standings || []).find((s) => s.team === name)),
      at: now,
      whatIf,
      trades,
    };
  }
  // 人の球団でなくなった球団の調べは捨てる
  const owned = new Set((league.members || []).map((m) => m.teamName));
  for (const name of Object.keys(reports)) if (!owned.has(name)) delete reports[name];
  if (!Object.keys(reports).length) delete league.staffReports;
}

/** 画面に出す形（自球団だけ）。トレード案は今も成り立つものだけ（選手が動いていたら外す） */
export function staffReportView(league, teamName, labelOf = (n) => n) {
  const report = league.staffReports?.[teamName];
  if (!report || report.year !== league.season?.year) return null;
  const has = (team, id) => (league.game?.teams?.[team]?.players || []).some((p) => p.id === id);
  const trades = (report.trades || [])
    .filter((t) => t.give.every((p) => has(teamName, p.id)) && t.get.every((p) => has(t.to, p.id)))
    .map((t) => ({ ...t, toLabel: labelOf(t.to), text: tradeIdeaText(t, labelOf(t.to)) }));
  return {
    games: report.games,
    at: report.at,
    every: STAFF_REPORT_EVERY,
    whatIf: whatIfRows(report.whatIf),
    trades,
  };
}
