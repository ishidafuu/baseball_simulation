import {
  withPace,
  leagueRaces,
  chronicleView,
  teamChronicle,
  koshienNoteOf,
  remainingGames,
} from './chronicle.mjs';
import { isLiveSession } from './sessions.mjs';
import { roleFor } from '../src/online/tactics.js';
import { getDeception } from '../src/game/deception.js';
import { getBatterType, BATTER_TYPE_LABEL } from '../src/game/batterType.js';
import { expectedNaturalGrowth, teamRankMult } from '../src/season/growthSystem.js';
import {
  PHASE_LABELS,
  ONLINE_SCHEMA,
  ONLINE_ENGINE_VERSION,
  CAMP_ROUNDS,
  phaseDeadlineAt,
  requireOnline,
  seasonStage,
  ROSTER_LIMIT,
  ROSTER_STANDARD,
} from '../src/online/shared.js';
import { isCurrent, migrationState } from '../src/online/leagueMigration.js';
import {
  withStarters,
  leagueLeaders,
  teamSeasonStats,
  abilityLeaders,
  careerLeaders,
  formerCareers,
} from './leagueBoard.mjs';
import { packSummary, packsForMember } from '../src/online/rosterPack.js';
import { ageOutlook } from '../src/online/ageOutlook.js';
import { diagnoseTeam } from '../src/online/teamDiagnosis.js';
import { staffReportView } from './staffReport.mjs';
import { teamRatings } from '../src/online/teamRatings.js';
import { ownerRecords } from './ownerRecords.mjs';
import { seasonReview } from './seasonReview.mjs';
import { strategyStats } from '../src/online/strategyStats.js';
import { tiesArticles } from '../src/online/hometown.js';
import { teamDisplayOf, teamHomeOf, teamLabelIn } from '../src/online/membership.js';
import { attachTeamLogos } from '../src/online/look/teamLogo.js';
import {
  currentPlayerStats,
  currentSeasonStats,
  playerPeriods,
  playerYears,
  storedGame,
  gameSummary,
  decisionRefs,
  slimGame,
  statisticsContext,
} from './recordedViews.mjs';
import { recordForPlayer } from './recordedStats.mjs';
import { getAIReleaseCandidates, releaseScore } from '../src/game/contractRules.js';
import { SEASON_TURNS, PYRAMID_LEAGUES } from '../src/online/pyramidLeague.js';
import { ownStaffView, leagueStaffView, teamStaffView, phasePlanBy } from './coachView.mjs';
import { releaseBiasFor, campPlanFor, phaseDelegated, staffOf, waitsFor } from './coachEngine.mjs';
import { createTradeJudge } from './tradeJudge.mjs';
import { yearSummaryFor } from './yearSummary.mjs';
import { CPU_ACCEPT_MARGIN } from '../src/online/trades.js';
import { STRENGTH_GAP_LIMIT } from '../src/online/tradeSearch.js';
import { TRADE_FACTOR_LIMIT, tradeEyeNote } from '../src/online/coaches.js';
import {
  tokyoDay,
  INBOX_LIMIT,
  STARTER_LOCK_TURNS,
  STARTER_PICK_GAMES,
} from '../src/online/social.js';
import { canPickStarters, starterContext, ownGamesByDate } from './starterPicks.mjs';
import { exhibitionsView } from './exhibition.mjs';
import { proWatchList } from './proDraft.mjs';
import { tryoutInterest, tryoutPickOrder } from '../src/online/tryoutPlan.js';
import { situationalBefore } from '../src/online/look/situational.js';
import { freeAgentWindowOpen, releasedByOwn } from './freeAgents.mjs';

/** 指導者のキャンプの案を画面に渡す形に（メイン練習は `main`、覚えさせる的 `aims` は渡さない） */
const suggestedCamp = (plan) => {
  if (!plan) return null;
  const { assignments, aims, ...rest } = plan;
  return { ...rest, main: assignments || {} };
};

/**
 * セット（24人）の選手。能力は全部、記録や経歴は載せない（まだ所属していない）。
 * ⚠ 20セット×24人＝480人。記録・経歴まで載せるとビューが重くなる。
 */
const packView = (pack) => ({
  ...packSummary(pack),
  takenBy: pack.takenBy || null,
  // ⚠ **能力は全部載せる**（監査 2026-11-13・いしだ「おすすめで」）。以前は表の列ぶん
  //    だけに削り、「残りは選手名を押した先で見る」としていたが、押した先も同じ
  //    削った選手なので回復・体幹・バント・変化球が「—」だった。全部載せても
  //    480人で gzip 約+16KB（実測 19KB→35KB）で、この手続きの間だけ。
  //    ⚠ 隠す値（成長力 `growthPotential` など）は載せない。`playerView` から能力だけ拾う
  players: pack.players.map((p) => {
    const v = playerView(p);
    return {
      id: p.id,
      name: p.name,
      age: p.age,
      position: p.position,
      rank: p.rank || 'C',
      isTwoWay: !!p.isTwoWay,
      deception: v.deception,
      batterType: v.batterType,
      batting: v.batting,
      pitching: v.pitching,
      fielding: v.fielding,
      physical: v.physical,
      catching: v.catching,
      personality: v.personality,
      positionFitness: v.positionFitness,
    };
  }),
});

// ⚠ 自然成長（`naturalGrowth`）は `playerViewWithGrowth` が足す。ここで求めると、
//    セット選択の約480人（`packView`）や他球団の名簿（`projectTeamInfo`）のように
//    すぐ捨てる所でも1人ずつ成長の式を回すことになる
const playerView = (p) => ({
  id: p.id,
  isActive: p.isActive !== false,
  name: p.name,
  age: p.age,
  condition:
    Number.isInteger(p.condition) && p.condition >= 0 && p.condition <= 4
      ? p.condition
      : null,
  position: p.position,
  number: p.number,
  fatigue: p.fatigue || 0,
  // ⚠ 名前とidや能力から決まる値は、アプリ用にここで求めて渡す（Web は手元で求める）。
  //    アプリに同じ式を書き写すと、片方だけ直したときに表示が食い違う
  deception: p.pitching ? getDeception(p) : undefined,
  batterType: p.batting ? BATTER_TYPE_LABEL[getBatterType(p)] : undefined,
  batting: p.batting,
  pitching: p.pitching,
  fielding: p.fielding,
  physical:
    p.physical &&
    Object.fromEntries(
      [
        'speed',
        'arm',
        'throws',
        'bodyStamina',
        'recovery',
        'muscle',
        'dexterity',
        'build',
      ]
        .filter((key) => p.physical[key] !== undefined)
        .map((key) => [key, p.physical[key]]),
    ),
  catching: p.catching && { lead: p.catching.lead },
  personality: p.personality && {
    discipline: p.personality.discipline,
    mental: p.personality.mental,
  },
  positionFitness: p.positionFitness,
  zoneProfile: p.zoneProfile,
  // ⚠ 打撃フォーム（オープン/スクエア/クローズ）。画面は得意ゾーンを
  //    名前とIDから組み直す（`batterZone.js`）ので、**変えた人の分は渡さないと絵がずれる**。
  //    変えていない選手は undefined で、画面が既定を導く
  battingStance: p.battingStance,
  growthPotential: p.growthPotential,
  growthModifier: p.growthModifier,
  origin: {
    highSchool: p.highSchool?.name,
    university: p.universityTeamName || p.universityName,
    previousTeam: p.previousTeam,
  },
  // ⚠ **チームの経歴**。「どの年にどこへ行ったか」を選手情報に出す。
  //    長くなりすぎないよう新しい順に8件まで（入団・移籍・退団が積まれる）
  careerHistory: Array.isArray(p.careerHistory)
    ? p.careerHistory
        .slice(-8)
        .map((h) => ({ type: h.type, year: h.year, label: h.label }))
    : [],
  seasonStats: p.seasonStats,
});
/**
 * `playerView` に自然成長（`naturalGrowth`）を足したもの。自球団の名簿とトライアウトの候補だけが使う。
 * ⚠ **画面に出すのはこちら**（いしだ 2026-11-20「表示を自然成長の平均と合わせたい」）。
 *    素質（`growthPotential` 0.3〜1.8）は素の個性で「平均いくつ伸びるか」ではない。
 *    年齢・出場量・プロ意識・調子まで含めた**次の年度替わりの1能力あたりの伸び**を出す。
 * ⚠ 対人リーグの12球団は年度替わりで全部 `online` の区分で伸びる（`advanceToNextYear` の
 *    `onlineTeamNames`）。`team` は球団の格（`teamRankMult`）とベテランの指導（`veteranBonusOf`）に使う。
 *    渡さないと独立リーグのランクC相当で出る（まだどの球団にも居ない選手）
 */
const playerViewWithGrowth = (p, team = null) => ({
  ...playerView(p),
  naturalGrowth: expectedNaturalGrowth(p, 'online', team ? teamRankMult(team) : 0.90, { team }),
});
/**
 * その年に自由契約で獲った選手の印（先方要望 #18）。CPU はトレードの値段を1にする（`tradeJudge.mjs`）。
 * 画面は「今季、自由契約で獲得（トレードの価値なし）」の札を出し、見込みメーターも1で数える
 */
const freeSignedMark = (l, p) =>
  p.freeSignedYear != null && p.freeSignedYear === l.season?.year ? { freeSigned: true } : {};
const dateKey = (d) =>
  d ? (d.year || 0) * 10000 + (d.month || 0) * 100 + (d.day || 0) : Infinity;

/**
 * これからの試合。リーグ全体の直近と、自球団の直近を合わせて日付順に返す。
 *
 * ⚠ **日程の配列は日付順ではない**。`pyramidSchedule` はリーグごとに
 *    1年ぶんを並べてから次のリーグへ進むので、先頭は1部の試合で埋まる。
 *    以前は先頭から6件を取っていて、2部の球団には自球団の予定が
 *    シーズン中ずっと出なかった。
 * ⚠ 自球団の分を別に足すのは、画面の「自球団」絞り込みがこの一覧を
 *    絞るだけだから。リーグ全体の6件に自球団が無いと空になる。
 */
export function upcomingGames(schedule, ownTeam, size = 6) {
  const open = schedule
    .filter((g) => !g.result && g.home !== 'TBD' && g.away !== 'TBD')
    .sort((a, b) => dateKey(a.date) - dateKey(b.date) || a.id - b.id);
  const league = open.slice(0, size);
  const own = open
    .filter((g) => g.home === ownTeam || g.away === ownTeam)
    .slice(0, size);
  const ids = new Set(league.map((g) => g.id));
  return [...league, ...own.filter((g) => !ids.has(g.id))]
    .sort((a, b) => dateKey(a.date) - dateKey(b.date) || a.id - b.id)
    .map((g) => ({ id: g.id, date: g.date, home: g.home, away: g.away }));
}

/**
 * 自球団のこれからの試合を、近い順に。ホームの「今後の6試合」に使う。
 * 試合には**その球団の何試合目か**（`number`）を添える。
 *
 * ⚠ **自球団だけ**。リーグ全体の一覧は `upcomingGames`（試合結果の画面が使う）。
 * ⚠ 相手の決まっていない試合（`TBD`）は出さない。プレーオフの決勝は準決勝が
 *    終わるまで `TBD` で置かれる。
 */
export function ownUpcomingGames(schedule, ownTeam, size = 6) {
  // ⚠ **その球団の何試合目かを数える**。日付はゲーム内の暦で、1ターン＝1日の
  //    うえ休養日が飛ぶので、「4/18」と言われても何試合目かが読めない。
  //    消化済みも含めて日付順に並べ、その位置を番号にする。
  const own = ownGamesByDate(schedule, ownTeam);
  const upcoming = [];
  own.forEach((g, i) => {
    if (g.result) return;
    upcoming.push({
      id: g.id,
      date: g.date,
      // 1始まり。消化済みを含めた通し番号
      number: i + 1,
      home: g.home,
      away: g.away,
    });
  });
  return upcoming.slice(0, size);
}

/**
 * 球団ごとの今の連続（`{ 球団: { kind: 'W'|'L'|'D', count } }`）。今季の公式日程の終わった試合から数える。
 * ⚠ 日程は日付順とは限らないので並べ直す（`ownRecentGames` と同じ並べ方）
 */
export function teamStreaks(schedule) {
  const played = (schedule || [])
    .filter((g) => g.date && g.result && g.home !== 'TBD' && g.away !== 'TBD')
    .sort((a, b) => dateKey(a.date) - dateKey(b.date) || a.id - b.id);
  const streaks = {};
  for (const g of played) {
    const { homeScore: h, awayScore: a } = g.result;
    for (const [team, mine, theirs] of [
      [g.home, h, a],
      [g.away, a, h],
    ]) {
      const kind = mine > theirs ? 'W' : mine < theirs ? 'L' : 'D';
      const now = streaks[team];
      streaks[team] =
        now?.kind === kind ? { kind, count: now.count + 1 } : { kind, count: 1 };
    }
  }
  return streaks;
}

/**
 * その試合の本塁打（打った人と「何号」）。
 *
 * ⚠ **記録（`league.records`）から引く**。日程の `result` には打席の中身が
 *    残っていない（1試合100KBになるので削っている）。
 * ⚠ 何号かは記録を取ったときに置いた `seasonHomeruns`（その試合までの通算）。
 *    古い試合には無いので、そのときは番号を付けずに名前だけ返す。
 * ⚠ 1試合に2本なら `通算-1号` と `通算号`。
 * ⚠ **多すぎたら切る**。ホームの枠は決まっているので、4本以上は数だけ添える。
 */
function homerunsOf(league, game, year) {
  const box = league.records?.seasons?.[year]?.games?.[game.id];
  if (!box?.teams) return null;
  // ⚠ 記録がある試合は**本塁打0でも空の配列**を返す（画面が「なし」と出せる。
  //    null は「記録そのものが無い試合」）
  const hit = [];
  for (const [teamName, lines] of Object.entries(box.teams))
    for (const line of lines) {
      const n = line.batting?.homeruns || 0;
      if (!n) continue;
      for (let i = 0; i < n; i += 1)
        hit.push({
          name: line.name,
          team: teamName,
          number: line.seasonHomeruns
            ? line.seasonHomeruns - (n - 1 - i)
            : null,
        });
    }
  return hit;
}

/**
 * 自球団の**直近の試合**（新しい順ではなく**古い順**で返す。画面が上から並べる）。
 *
 * ⚠ リーグ全体の `results`（直近14試合）では足りない。12球団は毎ターン6試合
 *    するので、14試合では自球団は2〜3試合しか入らない。
 * ⚠ 通し番号の数え方は `ownUpcomingGames` と**同じ**にすること。片方だけ
 *    数え方を変えると、同じ試合が画面の左右で違う番号になる。
 */
export function ownRecentGames(schedule, ownTeam, size = 5, league = null) {
  const own = ownGamesByDate(schedule, ownTeam);
  const played = [];
  own.forEach((g, i) => {
    if (!g.result) return;
    played.push({
      id: g.id,
      date: g.date,
      number: i + 1,
      home: g.home,
      away: g.away,
      homeScore: g.result.homeScore,
      awayScore: g.result.awayScore,
      // ⚠ **勝敗・セーブの投手を渡す**（いしだ要望）。ホームの「直近」は
      //    点差しか出ておらず、誰が投げて決まったのかが分からなかった。
      //    ⚠ `decisionRefs` で id と名前だけに削る。記録には投手まるごと
      //       （能力・成績・経歴）が入っていて、1試合で約4KBある
      decisions: decisionRefs(g.result.decisions),
      // ⚠ 本塁打（打った人と何号）。直近の行の高さを今後の行にそろえるために
      //    足した（いしだ要望）。記録の無い試合では null
      homeruns: league ? homerunsOf(league, g, league.season.year) : null,
      // 回ごとの得点と得点経過（アプリの速報再生・試合の詳細）。記録の無い試合では null
      lineScore: g.result.lineScore || null,
      scoring: league
        ? league.records?.seasons?.[league.season.year]?.games?.[g.id]?.scoring || null
        : null,
    });
  });
  return played.slice(-size);
}

export function projectLineup(team) {
  // ⚠ 救援の順番は**名簿に居る選手だけ**返す（2026-11-20 監査）。保存した `pitcherOrder` を
  //    そのまま返すと、退団・トレードで居なくなった選手の id も画面とアプリへ渡り、
  //    アプリはそれをそのまま送り返していた（サーバーは `reliefOrderOf` で落とすので
  //    害は無いが、画面へ返す形に居ない選手が残る）。登録を外れた選手は名簿に居るので残す
  const onRoster = new Set((team.players || []).map((p) => p.id));
  const pitcherOrder = (team.pitchingRotation?.pitcherOrder || []).filter((id) =>
    onRoster.has(id),
  );
  return {
    battingOrder: (team.lineupSettings?.battingOrder || []).filter(
      (e) => e.position !== 'pitcher',
    ),
    starters: team.pitchingRotation?.starters || [],
    strategy: team.strategy || {},
    ...(team.pitchingRotation?.pitcherRoles ||
    team.pitchingRotation?.closer ||
    team.pitchingRotation?.setupMen?.length ||
    team.pitchingRotation?.middleRelievers?.length
      ? {
          // ⚠ 野手は投手起用に加えた選手だけ（先発ローテか、役割を保存した野手。二刀流）。
          //    全員を載せると、画面が全野手を投手起用に入っているものとして読む
          pitcherRoles: Object.fromEntries(
            team.players
              .filter(
                (p) =>
                  p.isActive !== false &&
                  (p.position === 'pitcher' ||
                    team.pitchingRotation.starters?.includes(p.id) ||
                    Object.hasOwn(
                      team.pitchingRotation.pitcherRoles || {},
                      String(p.id),
                    )),
              )
              .map((p) => [
                p.id,
                roleFor(
                  team.pitchingRotation.pitcherRoles?.[p.id] ??
                    (team.pitchingRotation.closer === p.id
                      ? 'closer'
                      : team.pitchingRotation.setupMen?.includes(p.id)
                        ? 'setup'
                        : team.pitchingRotation.middleRelievers?.includes(p.id)
                          ? 'long'
                          : undefined),
                  team.pitchingRotation.starters?.includes(p.id),
                ),
              ]),
          ),
          // ⚠ **同じ役割の中の順番**（いしだ 2026-11-20）。画面はこれを読んで並べ、
          //    保存で送り返す。無い球団（前からある保存）は名簿の並び＝今までの順
          ...(pitcherOrder.length ? { pitcherOrder } : {}),
        }
      : {}),
    ...(team.onlineTactics ? { tactics: team.onlineTactics } : {}),
  };
}
/**
 * 途中参加した人の球団が、選んだセットで始まる時刻（＝キャンプの締め切り。月曜0時の開幕）。
 * 名簿の入れ替えはキャンプの終わり（`applyPendingPacks`）なので、キャンプの最中なら
 * その締め切り、まだなら次のキャンプの締め切りの見込み。分からなければ null。
 *
 * ⚠ 画面に「次の日曜」と書くだけだと、日曜のキャンプ中に参加した人には
 *    今日なのか来週なのか分からなかった（いしだ指摘: 決めた後に何が起きるか
 *    分からず、画面が止まって見えた）。日時で出すためにここで決める。
 */
function packJoinsAt(l) {
  if (l.phase?.kind === 'camp') return l.phase.deadline || null;
  const base = l.phase?.deadline || l.nextAdvanceAt;
  if (!base) return null;
  try {
    return phaseDeadlineAt('camp', base);
  } catch {
    return null;
  }
}
const pendingPackAuto = (phase, member) =>
  !!phase && !!member.packSeed && phase.kind !== 'pack_select';
/** 地元紙の「縁」の記事（地元出身・次の相手との同窓対決） */
function tiesFor(l, teamName, team, teamLabels) {
  // ⚠ **地元は選んだ地方で引く**（いしだ 2026-11-20「北海道や東北、関東、信越など、
  //    最初に選んでから地域名を打つのはどうですか？」）。選んでいなければ地名から引く
  // ⚠ 地名から地方を引いて渡さないこと（既定の球団の地元が地方全体に広がっていた。2026-11-20 監査）
  const own = (l.teams || []).find((t) => t.name === teamName);
  const { city, region } = teamHomeOf(own);
  const next = ownUpcomingGames(l.season?.schedule || [], teamName, 1)[0];
  const oppName = next ? (next.home === teamName ? next.away : next.home) : null;
  const short = (name) => teamLabels[name]?.short || name;
  return tiesArticles({
    city,
    region,
    short: short(teamName),
    players: team?.players || [],
    opponent: oppName ? { short: short(oppName), players: l.game?.teams?.[oppName]?.players || [] } : null,
  });
}

/** 自球団の診断。同じ部の球団と比べる（部分けの無いリーグは全球団と） */
function diagnosisFor(l, teamName, team, statsOf) {
  const names = l.season?.settings?.teamNames || [];
  const tier = (l.teams || []).find((t) => t.name === teamName)?.league;
  const same = tier ? names.filter((name) => (l.teams || []).find((t) => t.name === name)?.league === tier) : names;
  const rivals = same.map((name) => ({ name, players: l.game?.teams?.[name]?.players || [] }));
  return diagnoseTeam({
    team,
    teamName,
    rivals,
    results: l.season?.results || [],
    statsOf,
    leagueName: (tier && PYRAMID_LEAGUES.find((x) => x.id === tier)?.name) || 'リーグ',
  });
}

/**
 * ドラフトの気配（NPB が注目している選手。`proDraft.mjs` の `proWatchList`）。
 * ⚠ 288人の点を数えるので、同じリーグの同じ版・同じ日なら1回だけ作る（参加者ごとの投影で使い回す）。
 * ⚠ 途中参加でセットを待っている球団は外す（指名と同じ）。
 */
const proWatchCache = new WeakMap();
export function proWatchFor(l) {
  const d = l.season?.currentDate;
  const key = `${l.revision}:${d?.month}:${d?.day}:${l.season?._draftDone ? 1 : 0}`;
  const hit = proWatchCache.get(l);
  if (hit?.key === key) return hit.rows;
  const names = l.season?.settings?.teamNames || [];
  const teams = Object.fromEntries(names.filter((n) => l.game.teams[n]).map((n) => [n, l.game.teams[n]]));
  const skip = new Set((l.members || []).filter((m) => m.packSeed).map((m) => m.teamName));
  const rows = proWatchList(l, teams, skip);
  proWatchCache.set(l, { key, rows });
  return rows;
}
/** 名簿の選手に付ける札（`{ npb, level }`）。注目されていなければ何も足さない */
const watchMark = (watch, p) => {
  const w = watch.get(p.id);
  return w ? { proWatch: { npb: w.npb, level: w.level } } : {};
};

/**
 * 参加者のビューを何人ぶんも続けて作るときに、リーグ全体で同じ部分を使い回す入れ物。
 * `projectLeague(…, shared)` に同じものを渡すと、2人目からは順位・リーダー・球団史・12球団の戦力などを
 * 作り直さない（保存のたびに参加者の人数ぶん＝最大12回作っていた。監査 2026-11-23 の整理の候補2）。
 * ⚠ **同じリーグの同じ状態の間だけ**使うこと（作ってからリーグを変えたら新しい入れ物にする）。
 *    保存のときのように「命令が済んでから全員ぶん作る」ところで使う。念のため版（`revision`）が
 *    変わっていたら作り直すが、版を上げずに書く処理（最後に来た時刻など）もあるので頼りにしない
 */
export const createViewShared = () => ({ league: null, revision: null, wide: null, items: null });
const sharedFor = (shared, l) => shared?.league === l && shared.revision === l.revision;

/**
 * リーグ全体で同じ部分（参加者によらない）。`shared` があればそこに置いて使い回す。
 * ⚠ ここに入れるのは**誰が見ても同じもの**だけ。自球団・本人で変わるものを入れると、他の人に漏れる
 */
function leagueWideOf(l, shared) {
  if (sharedFor(shared, l) && shared.wide) return shared.wide;
  const statistics = statisticsContext(l);
  // ⚠ **表示名は内部名と別に持つ**。参加した人が付けた球団名を画面に出すため。
  //    内部名（`teamName` / 順位表 / 日程）は記録の選手キーまで貫いているので
  //    変えられない。表示のときだけこの表で引く。
  // ⚠ 略称は**名前を付け替えたときだけ**表示名の頭3文字にする。参加すると表示名は
  //    既定の名前（内部名と同じ）でも必ず入るので、`displayName` の有無で分けると
  //    名前を付けずに入った球団まで「新潟ブ」のようになっていた（再監査 F16）
  // ⚠ **地域名を付けた球団は、略称はその地域名**（いしだ 2026-11-20「地域名とチーム名を
  //    分けましょう。じゃないと略称名がダサくなってしまう」）。分けずに付け替えた
  //    古い球団だけ、今までどおり頭3文字にする
  const teamLabels = Object.fromEntries(
    // ⚠ 名前ひとそろいの作り方は `membership.js` の `teamDisplayOf`（2か所に書かない）
    (l.teams || []).map((t) => [t.name, teamDisplayOf(t)]),
  );
  // 球団ロゴ（版22）。人が作ったもの、無ければ「おまかせ」の1番目を載せる。
  // ⚠ 自動のロゴもここで作って送る。画面（Web・アプリ）は載ってきた重ねを描くだけにする
  const savedLogos = new Map((l.teams || []).map((t) => [t.name, t.logo]));
  attachTeamLogos(teamLabels, (name) => savedLogos.get(name));
  const labelOf = (name) => teamLabels[name]?.label || name;
  // ⚠ 成績の引き当ては**1回だけ**。12球団×24人＝288人を、ベスト5と
  //    チーム打率・チーム防御率で別々に引くと、同じ計算を2度する
  const seasonStatsCache = new Map();
  const seasonStatsOf = (teamName, player) => {
    if (!seasonStatsCache.has(player.id))
      seasonStatsCache.set(
        player.id,
        currentSeasonStats(l, teamName, player, statistics),
      );
    return seasonStatsCache.get(player.id);
  };
  // 球団史（リーグ全体の最近のもの）。表彰（`honors`）は「その年のまとめ」でも使い回す
  const chronicle = chronicleView(l);
  // ドラフトの気配（リーグ全体。紙面の記事と名簿の札）
  const proWatch = proWatchFor(l);
  const wide = {
    statistics,
    teamLabels,
    labelOf,
    seasonStatsOf,
    chronicle,
    proWatch,
    watchById: new Map(proWatch.map((w) => [w.id, w])),
  };
  if (shared) {
    shared.league = l;
    shared.revision = l.revision;
    shared.wide = wide;
    shared.items = null;
  }
  return wide;
}

/**
 * ビューのうちリーグ全体で同じ項目（順位・リーダー・マジック・12球団の戦力・通算ランキングなど）。
 * `leagueWideOf` の入れ物に一緒に置き、2人目からは使い回す。
 * ⚠ 誰が見ても同じものだけ（自球団・本人で変わるものを入れない）
 */
function leagueWideItems(l, wide, shared) {
  if (sharedFor(shared, l) && shared.items) return shared.items;
  const { teamLabels, labelOf, seasonStatsOf } = wide;
  // 球団ごとのレギュラーシーズンの残り試合（ペースとマジックで共用。日程を2回なめない）
  const left = remainingGames(l.season.schedule);
  const items = {
    // 球団ごとの所属リーグ（'A'＝1部、'B'＝2部）。順位表を部ごとに分けるため
    teamLeagues: Object.fromEntries(
      (l.teams || []).map((t) => [t.name, t.league]),
    ),
    teamStreaks: teamStreaks(l.season.schedule),
    leaders: withPace(leagueLeaders(l, seasonStatsOf, labelOf), l, left),
    races: leagueRaces(l, left),
    seasonReview: seasonReview(l, (name) => teamLabels[name]?.short || name),
    teamStats: teamSeasonStats(l, seasonStatsOf),
    teamRatings: Object.fromEntries(
      (l.season.settings.teamNames || []).map((name) => {
        const t = l.game.teams[name];
        return [name, t ? teamRatings(t.players || [], projectLineup(t)) : null];
      }),
    ),
    abilityLeaders: abilityLeaders(l, labelOf),
    careerLeaders: careerLeaders(l),
    results: l.season.results.slice(-14).map((g) => ({
      gameId: g.gameId,
      date: g.date,
      home: g.home,
      away: g.away,
      homeScore: g.result.homeScore,
      awayScore: g.result.awayScore,
      decisions: decisionRefs(g.result.decisions),
    })),
  };
  if (sharedFor(shared, l)) shared.items = items;
  return items;
}

/**
 * @param shared 何人ぶんも続けて作るときの入れ物（`createViewShared`）。無ければ毎回作る
 */
export function projectLeague(bundle, userId, sessionId, adminId, shared = null) {
  const l = bundle.league;
  if (!l) return { setupRequired: true, isAdmin: userId === adminId };
  // ⚠ **古い形のまま投影しない**。ビューには最新の版の印を押すので、
  //    中身が古いまま投影すると「新しい形です」と嘘をつくことになる。
  //    移行できる場合は画面から取り込めるので、それも伝える。
  if (!isCurrent(l)) {
    const info = migrationState(l);
    return {
      versionMismatch: true,
      isAdmin: userId === adminId,
      canMigrate: info.state === 'migratable',
      reason: info.reason || null,
      writable: isLiveSession(bundle.sessions, userId, sessionId),
    };
  }
  const member = l.members.find((m) => m.userId === userId);
  // ⚠ **参加者でなくても「招待コードを入れる画面」までは返すこと**。
  //    ここで null（＝403）にすると、招待された人はログインした途端に
  //    締め出され、コードを入れる場所に辿り着けない（鶏と卵になる）。
  if (!member)
    return {
      joinRequired: true,
      isAdmin: userId === adminId,
      revision: l.revision,
      writable: isLiveSession(bundle.sessions, userId, sessionId),
    };
  const team = l.game.teams[member.teamName];
  // リーグ全体で同じ部分（表示名・成績の引き当て・球団史・ドラフトの気配など）。`leagueWideOf`
  const wide = leagueWideOf(l, shared);
  const { statistics, teamLabels, labelOf, seasonStatsOf, chronicle, proWatch, watchById } = wide;
  const phase = l.phase;
  // 予告先発の重ね方。自球団の指名は確定前から、ほかの球団の指名は確定してから出す
  // ⚠ 確定したときに控えた先発（`lockStarters`）も重ねる。試合の日はその投手が投げる
  const pickContext = starterContext(l, member.teamName);
  // ⚠ 順位・リーダー・12球団の戦力など、誰が見ても同じ項目（`leagueWideItems`）
  const items = leagueWideItems(l, wide, shared);
  return {
    // ⚠ **このビューを作ったコードの版**。`LeagueService.view` がここを見て、
    //    古い形のリーグを表示させない。ビューは保存済みのものがそのまま
    //    返ることがあり（`SupabaseStore.readView`）、その経路はリーグ本体を
    //    読まないので `assertLeagueVersion` が一度も走らない。実際、
    //    固定4球団の頃のリーグが2部制のコードで**そのまま表示された**。
    schema: ONLINE_SCHEMA,
    // ⚠ 計算の版も押す（形が同じで計算だけ上がったときに、保存済みのビューを止めるため）
    engineVersion: ONLINE_ENGINE_VERSION,
    revision: l.revision,
    status: l.status,
    error: l.error,
    teamName: member.teamName,
    year: l.season.year,
    // 選手枠の上限と標準の人数。アプリはこれを読む（古いアプリが持っている数が古いと、
    // トレード・トライアウトの確かめがサーバーとずれるため。無ければアプリの持っている数）
    rosterLimit: ROSTER_LIMIT,
    rosterStandard: ROSTER_STANDARD,
    lastCamp: l.campResults?.[userId] || null,
    // トライアウトで入った選手・交渉して他球団に取られた選手（`resolveTryout`）
    lastTryout: l.tryoutResults?.[userId] || null,
    // 年度更新の伸び・衰えと引退（`offseasonChanges`）。次の年度更新まで残る
    lastOffseason: l.offseasonResults?.[userId] || null,
    // いまの段階（1年の流れの帯）。`seasonStage` の説明を参照
    stage: seasonStage({
      phaseKind: phase?.kind,
      regularLeft: l.season.schedule.some(
        (g) => g.phase === 'regular_season' && !g.result,
      ),
      regularPlayed: l.season.schedule.some(
        (g) => g.phase === 'regular_season' && g.result,
      ),
      date: l.season.currentDate,
    }),
    teamNames: l.season.settings.teamNames,
    // ⚠ 一人用の編成画面が `LEAGUE_SETTINGS.useDH` を見るので、
    //    リーグの設定をビューにも載せる（打順が8枠か9枠かが変わる）
    useDH: !!l.season.settings.useDH,
    currentDate: l.season.currentDate,
    // ⚠ **シーズンのターン数はビューに載せる**。画面が `SEASON_TURNS` を直に
    //    読むと、進行中のリーグ（組んだ日程は120ターン）に新しい総数を
    //    当ててしまい「第121ターン / 160」と日程に無い数が出る
    seasonTurns: l.season.settings.seasonTurns || SEASON_TURNS,
    nextAdvanceAt: l.nextAdvanceAt,
    isAdmin: userId === adminId,
    // 管理者だけ: 球団 → 参加者の識別子（リーグ管理の「CPUに戻す」に使う）
    ...(userId === adminId
      ? { adminMembers: Object.fromEntries(l.members.map((m) => [m.teamName, m.userId])) }
      : {}),
    writable: isLiveSession(bundle.sessions, userId, sessionId),
    hasBackup: !!bundle.backup,
    // ⚠ 締め切りはビューに載せる。定期進行の判定（`isDue`）がこれを見て、
    //    フェーズ中（status が running でない）でも起動する必要がある
    phaseDeadline: l.phase?.deadline || null,
    // ⚠ 検証モード。管理画面に手動進行のボタンを出すかの判断に使う
    testMode: l.testMode === true,
    teamLabels,
    // 球団ごとの所属リーグ（'A'＝1部、'B'＝2部）。順位表を部ごとに分けるため。
    // ⚠ 順位表（`standings`）は全12球団を通した並びなので、そのままだと
    //    1部と2部が混ざって見える。
    teamLeagues: items.teamLeagues,
    // 人が持っている球団 → その人の呼び名。順位表に括弧で添える。
    // ⚠ CPUは載せない（誰かが持っているように見える）。
    // ⚠ 呼び名が球団名と同じときも載せない。参加時の既定が球団名なので、
    //    そのままだと「湘南サンズ（湘南サンズ）」と2回並ぶ
    teamOwners: Object.fromEntries(
      (l.members || []).map((m) => [
        m.teamName,
        m.label && m.label !== labelOf(m.teamName) ? m.label : '',
      ]),
    ),
    members: l.members.map((m) => ({
      label: m.label,
      teamName: m.teamName,
      // ⚠ 自チーム情報の画面が「いまの球団名」を出すのに使う
      displayName: m.displayName || teamLabels[m.teamName]?.label || m.teamName,
      // ⚠ 手続きが待つかどうかと同じ判定（`coachEngine` の `waitsFor`）。2か所に書かない
      ready: !!phase && !waitsFor(l, m),
      // ⚠ 途中参加でセットを待っている人の球団は、キャンプまでCPUが決める
      //    （手続きはこの人の決定を待たない。`coachEngine` の `waitsFor`）
      ...(pendingPackAuto(phase, m) && !phase?.submissions[m.userId]?.ready
        ? { cpu: true }
        : {}),
      // ⚠ 手続きを指導者に任せた球団も待たない（`waitsFor`）。一覧に「指導者に任せています」と出す
      ...(phaseDelegated(l, m) ? { delegated: true } : {}),
      // オーナーのひとこと（順位表・紙面に出す）
      ...(m.comment?.text ? { comment: m.comment.text, commentAt: m.comment.at || null } : {}),
      // しばらく来ていない（指導者に任せた扱い）
      ...(m.away ? { away: true } : {}),
      // 最後に来た日（日本時間の日付だけ。⚠ 時刻は出さない。画面が「今日・昨日・N日前」にする）
      ...(m.lastSeenAt ? { lastSeenDay: tokyoDay(m.lastSeenAt) } : {}),
    })),
    standings: l.season.standings,
    // 球団ごとの今の連勝・連敗（全国紙の「○○、5連勝」）。引き分けは続きを切る
    teamStreaks: items.teamStreaks,
    // ⚠ 各項目の上位10人（Web は5人まで出す）。12球団×24人をなめるので**1回の投影で1度だけ**作る
    // ⚠ 数える項目の上位には「このままなら年間○」（`pace`）を添える
    leaders: items.leaders,
    // 優勝・昇格・残留のマジックと決定（部ごと）。手続きの時期も決着は残す
    races: items.races,
    // 節目の記録・引退・裏の大会（リーグ全体の最近のもの）
    chronicle,
    // 今季総括号（年度更新のあと〜開幕前だけ。文はサーバーが作る。`seasonReview.mjs`）
    seasonReview: items.seasonReview,
    // 記録完備時は出場当時の球団に集計する。旧・部分記録の控えには同じ個人成績を使う。
    teamStats: items.teamStats,
    // チーム能力値（チーム分析のレーダー。全球団。見せるだけで強さには効かない。`teamRatings.js`）
    teamRatings: items.teamRatings,
    // ⚠ 能力ランキングは**リーグ全球団**の中で並べる。画面は自球団の名簿しか
    //    持っていないので、並べ替えはここで済ませて渡す
    abilityLeaders: items.abilityLeaders,
    // 通算成績ランキング（リーグ全球団の選手。退団した選手も残す）
    careerLeaders: items.careerLeaders,
    results: items.results,
    // ⚠ ホームに出す**自球団の次の6試合**。リーグ全体の一覧（`upcoming`）とは
    //    別物。試合結果の画面はリーグ全体を使うので、そちらを絞らないこと。
    //    ⚠ ここだけ `seasonStatsOf` を渡して、先発予定に投げる手と今季成績を
    //       重ねる（`upcoming` は名前だけでよい）
    // ⚠ 予告先発（`starterPicks.mjs`）を重ねる。相手の指名は確定してから見える
    nextGames: withStarters(
      ownUpcomingGames(l.season.schedule, member.teamName, 5),
      l.game.teams,
      seasonStatsOf,
      pickContext,
    ),
    // ⚠ ホームの左に出す**自球団の直近5試合**。リーグ全体の `results`（14件）では
    //    12球団ぶんが混ざって自球団が2〜3試合しか入らない
    recentGames: ownRecentGames(l.season.schedule, member.teamName, 5, l),
    // ⚠ 並べ方は `upcomingGames` が正本（日付順・自球団を必ず含む）。
    //    先発予定はその上に重ねるだけにする
    // ⚠ 先発予定の今季成績も重ねる（2026-12-01 いしだ「自チーム以外の対戦カードの先発投手成績も表示して」。
    //    ホームの今日の一戦の札が、ほかの試合の先発にも顔と「〇勝〇敗 防〇」を出す。`look/todayGame.js` の `otherStarters`）
    upcoming: withStarters(
      upcomingGames(l.season.schedule, member.teamName),
      l.game.teams,
      seasonStatsOf,
      pickContext,
    ),
    // 予告先発を選ぶ画面（ローテのページ）。この先の試合と、確定までのターン数
    starterPlan: {
      lockTurns: STARTER_LOCK_TURNS,
      canPick: canPickStarters(l, member),
      games: withStarters(
        ownUpcomingGames(l.season.schedule, member.teamName, STARTER_PICK_GAMES),
        l.game.teams,
        seasonStatsOf,
        pickContext,
      ),
      picks: member.starterPicks || {},
    },
    roster: team.players.map((p) => ({
      ...playerViewWithGrowth(p, team),
      ...currentPlayerStats(l, member.teamName, p, statistics),
      ...watchMark(watchById, p),
      ...freeSignedMark(l, p),
      detailAvailable: true,
    })),
    // ⚠ ドラフトの気配（NPB が注目している選手。噂の出た日から指名の日まで）。
    //    `{ id, name, team, npb, level: 'watch' | 'hot' }`。紙面の「プロ注目」の記事はここから書く
    proWatch,
    seasonYears: [
      ...new Set([
        l.season.year,
        ...Object.keys(l.records?.seasons || {}).map(Number),
        ...l.history.map((h) => h.year),
      ]),
    ].sort((a, b) => b - a),
    gameDetailsAvailable: true,
    lineup: projectLineup(team),
    nextStarterId: team.pitchingRotation?.starters?.length
      ? team.pitchingRotation.starters[
          (team.pitchingRotation.currentStarterIndex || 0) %
            team.pitchingRotation.starters.length
        ]
      : null,
    phase: phase
      ? {
          id: phase.id,
          kind: phase.kind,
          label: PHASE_LABELS[phase.kind],
          // ⚠ 締め切りの有無で画面の文面が変わる
          deadline: phase.deadline || null,
          packs: l.packs?.map(packView),
          // ⚠ 甲子園で名を上げた人には、その年の成績を添える（`koshien`）
          candidates: (() => {
            if (!phase.candidates) return undefined;
            // ⚠ ほかの球団のリスト（先方要望 2026-11-21）。参加者は保存した交渉リスト、CPU は狙いの見込み
            //    （`openPhase` の `cpuLists`）。`first` は自分より先に指名する球団（前年の順位が上）
            const interest =
              phase.kind === 'tryout'
                ? tryoutInterest({
                    ownTeam: member.teamName,
                    order: tryoutPickOrder(l.season.standings),
                    // ⚠ 指導者に任せた人の提出は使われない（`resolvePhase` は標準案で決める）ので札にしない（監査 2026-11-21）
                    humanLists: Object.fromEntries(
                      l.members
                        .filter(
                          (m) =>
                            m.userId !== userId &&
                            phase.submissions[m.userId]?.plan?.rankedIds &&
                            !phaseDelegated(l, { ...m, away: false }),
                        )
                        .map((m) => [m.teamName, phase.submissions[m.userId].plan.rankedIds]),
                    ),
                    // ⚠ 開いた後に人が入った球団は CPU の見込みを出さない（同じ球団の札が2つ並んでいた）
                    cpuLists: Object.fromEntries(
                      Object.entries(phase.cpuLists || {}).filter(
                        ([teamName]) => !l.members.some((m) => m.teamName === teamName),
                      ),
                    ),
                  })
                : new Map();
            return phase.candidates.map((c) => {
              const view = playerViewWithGrowth(c, team);
              const note = koshienNoteOf(l, c.id);
              const listed = interest.get(c.id);
              return {
                ...view,
                ...(note ? { koshien: note } : {}),
                ...(listed ? { listedBy: listed } : {}),
                // 年度替わりの自主トレで伸びた人（`freeAgents.mjs` の `applySelfTraining`）。「自主トレ明け」の札
                ...(c.selfTrained != null && c.selfTrained === l.season.year ? { selfTrained: true } : {}),
              };
            });
          })(),
          // ⚠ 契約更改: 標準案（決めなかったときの案）で誰が・なぜ退団になるか。
          //    PC・スマホ・アプリが同じ理由を出すよう、サーバーで1回だけ作る
          //    （選び方そのもの `getAIReleaseCandidates` / `releaseScore` から）
          // ⚠ 指導者の考え（監督の時間軸）を、標準案と同じく当てる（`releaseBiasFor`）
          releaseAdvice:
            phase.kind === 'contract'
              ? Object.fromEntries(
                  getAIReleaseCandidates(
                    team.players,
                    releaseBiasFor(l, member.teamName),
                  ).map((id) => [
                    id,
                    releaseScore(team.players.find((p) => p.id === id)).reasons,
                  ]),
                )
              : undefined,
          // 標準案を出した人（「山田監督の案」）と、任せているか。手続きの画面の見出しに出す
          planBy: phasePlanBy(l, member.teamName, phase.kind),
          // ⚠ この手続きを指導者に任せているか。任せた手続きはこの人の決定を待たない
          //    （`coachEngine` の `waitsFor`）ので、「決めてください」の知らせを出さない（`notices.js`）。
          //    `planBy` は案を出す人が居ないと null になるので、これとは別に渡す
          delegated: phaseDelegated(l, member),
          submission: phase.submissions[userId] || null,
          // ⚠ キャンプは1クールずつ自分で実行する。どこまで終わったかを渡す
          //    （渡さないと、押すたびに「第1クール」のままに見える）
          camp:
            phase.kind === 'camp'
              ? {
                  rounds: phase.camp?.[userId]?.rounds || 0,
                  total: CAMP_ROUNDS,
                  plan: phase.camp?.[userId]?.plan || null,
                  // ⚠ **指導者の案（「意見を聞く」「任せる」のとき）**。まだクールを回して
                  //    いなければ、画面の下書きをこの案から始める。締め切りで回さなかった
                  //    クールに当たるのもこの案（`defaultPhasePlan` の camp）なので、
                  //    出さないと「おすすめ」を見ていたのに見たことのない案で回る
                  // ⚠ 育成の的のある選手のメイン練習は `main` で渡す（実行済みの指示と同じ名前。
                  //    Web の `CampPlanner` もアプリの `CampPanel` も `main` を読む）
                  suggested: phase.camp?.[userId]?.plan
                    ? null
                    : suggestedCamp(campPlanFor(l, member.teamName, team.players)),
                  // ⚠ 伸びた能力（このクール・通算）。画面のまとめに使う
                  last: phase.camp?.[userId]?.last || null,
                  // クールごとの伸び（`recordCampRound`）。キャンプ後の選手ごとの内訳に使う
                  byRound: phase.camp?.[userId]?.byRound || [],
                  gains: phase.camp?.[userId]?.gains || {},
                  events: phase.camp?.[userId]?.events || {},
                }
              : null,
        }
      : null,
    // ⚠ **途中参加した人の初期メンバー選択**。リーグ全体の手続きではなく、
    //    その人だけのもの。選んだセットは**次のキャンプ**で名簿に入る。
    //    セットは種から作り直す（20セット×24人を保存に抱えないため）。
    pendingPack: member.packSeed
      ? {
          chosen: member.pendingPackId || null,
          packs: packsForMember(member).map(packView),
          joinsAt: packJoinsAt(l),
          // キャンプの最中か（締め切りが決まっている）。でなければ joinsAt は見込み
          joinsInCamp: l.phase?.kind === 'camp',
        }
      : null,
    // ⚠ **自分が当事者のものだけ**渡す。他人同士の交渉が見えると、
    //    誰が誰を欲しがっているかが筒抜けになる
    trades: (l.trades || [])
      .filter((t) => t.from === userId || t.to === userId)
      .map((t) => ({
        id: t.id,
        mine: t.from === userId,
        fromTeam: t.fromTeam,
        toTeam: t.toTeam,
        // ⚠ 名前と守備位置まで渡す。idだけだと、相手の選手が画面で引けない
        offer: tradePlayers(l, t.fromTeam, t.offer),
        want: tradePlayers(l, t.toTeam, t.want),
        myTurn: (t.turn === 'to' ? t.to : t.from) === userId,
        countered: !!t.countered,
        canCounter: t.turn === 'to' && !t.countered && t.to === userId,
        updatedAt: t.updatedAt,
        // ひとこと（提案した側・逆提案した側）
        note: t.note || null,
        replyNote: t.replyNote || null,
        // CPU球団からの提案（返事はその場でCPUが出す）と、その期限（月・日）
        fromCpu: t.from === null,
        expires: t.expires ? { month: Math.floor(t.expires / 100) % 100, day: t.expires % 100 } : null,
      })),
    // 自由契約の選手（シーズン中の獲得。先方要望 #18）。公式戦の間だけ（一覧は芯の `league.freeAgents`）
    freeAgents: freeAgentsView(l, member, team),
    history: l.history,
    // その年のまとめ（年度更新の直後に出す。順位・入退団・主なトピックだけ）。
    // ⚠ 保存は増やさない（年度の記録・取引の記録・球団史から毎回組む）
    // ⚠ 出す時期（年度更新〜開幕した月）の外では null（`isYearSummaryTime`）
    yearSummary: yearSummaryFor(l, member.teamName, labelOf, chronicle.honors),
    // 年齢構成と3年後の見込み（自球団だけ。成長力を使うので他球団には作らない。`ageOutlook.js`）
    // ⚠ 途中参加で初期メンバーを待っている間（`packSeed`）は出さない。名簿はまだ CPU のときの
    //    選手で、次のキャンプで丸ごと入れ替わるので、その見込みは自分の球団の話にならない
    ageOutlook: member.packSeed ? null : ageOutlook(
      team.players,
      (l.season?.settings?.teamNames || []).flatMap((name) => (l.game?.teams?.[name]?.players || []).map((p) => p.age)),
    ),
    // オーナーの通算記録（オーナー名鑑。参加者全員。`ownerRecords.mjs`）
    owners: ownerRecords(l),
    // チーム診断「なぜ勝てない？」（自球団だけ。直せることを3つまで。`teamDiagnosis.js`）
    diagnosis: diagnosisFor(l, member.teamName, team, seasonStatsOf),
    // 編成会議（もしもの作戦・トレード調査。自球団だけ。定期進行が数試合に1回作る。`staffReport.mjs`）
    staffReport: staffReportView(l, member.teamName, labelOf),
    // 同窓・地元の縁（地元紙の記事。自球団と次の相手。飾り。`hometown.js`）
    ties: tiesFor(l, member.teamName, team, teamLabels),
    // 作戦別成績（自球団だけ。今季、方針の印のある試合。`strategyStats.js`）
    strategyStats: strategyStats(l.records?.seasons?.[l.season.year]?.games, member.teamName),
    // 参加した時刻（はじめての1週間の案内。`firstWeek.js`。リーグを作ったときの人には無い）
    joinedAt: member.joinedAt || null,
    notices: l.notices.slice(0, 4),
    // あなたへのお知らせ（トレードの返事・取り下げ、練習試合、予告先発の回避、おるすばん）
    // ⚠ 残している件数（`INBOX_LIMIT`）を全部送る。以前は10件に切っていて、残した後ろ半分が読めなかった
    inbox: (member.inbox || []).slice(0, INBOX_LIMIT),
    // 取引の記録の最近のもの（全部は `transactions` で読む）
    recentTransactions: (l.transactions || []).slice(0, 5),
    // 練習試合（申し込み中と、最近の結果）
    exhibitions: exhibitionsView(l, userId),
    // 指導者（監督・投手コーチ・野手コーチ）と任せ方・采配の内訳（`coachView.mjs`）
    staff: ownStaffView(l, member, team, labelOf),
    // リーグ全球団の指導者の顔ぶれと、最近の人事
    leagueStaff: leagueStaffView(l, labelOf),
  };
}

/**
 * 自由契約の選手の一覧と、自分の申し込み。期間の外・一覧が無いときは null。
 * ⚠ 決まるのは次の定期進行（`freeAgents.mjs` の `resolveFreeAgents`）。画面はそれを書く
 */
function freeAgentsView(l, member, team) {
  if (!l.freeAgents || !freeAgentWindowOpen(l)) return null;
  const year = l.season.year;
  const claim = (l.freeAgentClaims || []).find((c) => c.team === member.teamName);
  return {
    claim: claim ? claim.playerId : null,
    // 今週もう獲ったか（週に1人まで。週の印は定期進行で今週のぶんだけ残る）
    weekUsed: !!l.freeAgentSigned?.[member.teamName],
    rosterFull: team.players.length >= ROSTER_LIMIT,
    blocked: !!member.packSeed,
    players: l.freeAgents.players.map((p) => ({
      ...playerView(p),
      // 自由契約になって何年目か（解雇は年の終わりなので、次の年のシーズンが1年目）
      yearsFree: Math.max(1, year - (p.releasedYear ?? year - 1)),
      ...(releasedByOwn(p, member.teamName, year) ? { ownRelease: true } : {}),
    })),
  };
}

/** トレードに出ている選手を、画面に出すぶんだけ */
function tradePlayers(league, teamName, ids) {
  const players = league.game.teams[teamName]?.players || [];
  return (ids || []).map((id) => {
    const player = players.find((p) => p.id === id);
    // ⚠ 居ない選手（別のトレードで移った）も**消さずに出す**。黙って減ると
    //    「出したはずの選手が提案から消えた」ように見える
    return player
      ? {
          id,
          name: player.name,
          age: player.age,
          position: player.position,
          gone: false,
          ...freeSignedMark(league, player),
        }
      : { id, name: '（移籍済み）', position: null, gone: true };
  });
}

// 参加者向けに、確定済み名簿・今季成績・能力と、今の起用（打順・守備・ローテ・救援の役割）を公開する。
// 方針・作戦、次回先発、契約、未提出案や成長の内部値を含めない。
export function projectTeamInfo(bundle, userId, teamName, context = null) {
  const l = bundle.league;
  requireOnline(
    l?.members.some((m) => m.userId === userId),
    '参加者ではありません',
    403,
  );
  requireOnline(
    l.season.settings.teamNames.includes(teamName),
    '球団が見つかりません',
    404,
  );
  // ⚠ 全球団の索引（`buildTeamsIndex`）は1つの文脈を使い回す（球団ごとに全試合をなめ直していた）
  const statistics = context || statisticsContext(l);
  // いま名簿にいる人の記録の鍵 → 選手 id（歴代記録の「現役」の印と、名前を押して開く選手）
  const activeKeys = new Map(
    l.game.teams[teamName].players
      .filter((p) => p.onlinePlayerId)
      .map((p) => [p.onlinePlayerId, p.id]),
  );
  const labelOf = (name) => teamLabelIn(l, name);
  // トレードの値段。⚠ **CPUの判断と同じ関数**（`tradeJudge`）で作ること。画面の見込み
  //    メーターはこの値段で境目を引くので、別の式だと「受けるはず」と出したのに断られる。
  // ⚠ CPU球団の名簿は**その球団の事情こみ**（抜けると穴が空く主力ほど高く、代わりが
  //    居る選手は等倍）。参加者の球団は素の値段（CPUはもらう選手に事情を掛けない）
  const judge = createTradeJudge(
    Object.fromEntries(
      [...new Set(l.season.settings.teamNames)]
        .filter((name) => l.game.teams[name])
        .map((name) => [name, l.game.teams[name].players]),
    ),
    { year: l.season.year },
  );
  const isMemberTeam = l.members.some((m) => m.teamName === teamName);
  // スタメン（打順・守備）と投手陣（先発ローテ・救援の役割）。順位表から球団を押したときと、
  // 選手成績の「1番」「先発1」「抑え」の札に使う（先方要望 2026-11）。
  // ⚠ 打つ・守る顔ぶれは試合で誰でも見える。**方針・作戦（`strategy`・`tactics`）は出さない**
  //    （人の球団の采配は出さない。`teamStaffView` と同じ線引き）
  // eslint-disable-next-line no-unused-vars
  const { strategy, tactics, ...lineup } = projectLineup(l.game.teams[teamName]);
  const owner = l.members.find((m) => m.teamName === teamName);
  const teamWatch = new Map(proWatchFor(l).map((w) => [w.id, w]));
  return {
    teamName,
    readOnly: true,
    lineup,
    year: l.season.year,
    // ⚠ **その年のまとめは球団ごとに出す**（いしだ 2026-11-22「ホームのトップに
    //    表示されている『〇年目のまとめ』は、各チーム分析に入れて下さい」）。
    //    ホームの先頭から外し、チーム分析で球団を選んで見る形にした。
    //    中身は自球団と同じ関数で、順位は**その球団の部**・入退団は**その球団の分**。
    // ⚠ 出す時期の外（開幕した月の終わりより後）は `yearSummaryFor` が null を返す。
    //    毎回の応答に1年の大半は乗らない
    // ⚠ `honors` は渡さない（`yearSummaryFor` が要るときだけ自前で作る）。
    //    ここで `chronicleView(l)` を呼ぶと、時期の外でも毎回リーグ全体をなめ直す
    yearSummary: yearSummaryFor(l, teamName, labelOf),
    // 人の球団なら、オーナーの呼び名とひとこと（練習試合の申し込みにも使う）
    owner: owner
      ? { label: owner.label || null, comment: owner.comment?.text || null }
      : null,
    // 指導者（カード・CPU球団なら采配の内訳）。⚠ 人の球団の采配は出さない（`teamStaffView`）
    staff: teamStaffView(l, teamName, l.game.teams[teamName], labelOf),
    // 球団史（年表）・歴代記録・引退・節目。記録からさかのぼって作る
    chronicle: teamChronicle(l, teamName, activeKeys),
    // 引退・解雇・退団した選手の通算（通算成績の「球団ごと」の下に出す。先方要望 2026-11-16）
    formerCareers: formerCareers(l, teamName),
    // トレードの目安（CPU球団だけ）。CPUが受けるかを決める決まりの数字と、監督の見る目の一言。
    // ⚠ 数字は判断の式（`cpuTradeDecision`・`tradeFactor`）の定数をそのまま渡す。画面はこの幅で
    //    「足りない／監督しだい／受けるはず」を出すので、写しを持つと境目がずれる。
    trade: isMemberTeam
      ? null
      : {
          margin: CPU_ACCEPT_MARGIN,
          // 交換で開いてよい戦力の差（これを超える交換は値段が釣り合っても断る）
          gapLimit: STRENGTH_GAP_LIMIT,
          // ⚠ 監督がいない（指導者の仕組みが無い・監督の席が空き）と見る目は1倍で決まっているので、幅は0。
          //    いつも幅を渡すと、決まっている判断に「監督しだい」の帯が出た
          eyeLimit: staffOf(l, teamName).manager ? TRADE_FACTOR_LIMIT : 0,
          eyeNote: l.coaches ? tradeEyeNote(staffOf(l, teamName)) : null,
        },
    roster: l.game.teams[teamName].players.map((p) => {
      const visible = playerView(p);
      delete visible.growthPotential;
      delete visible.growthModifier;
      // ⚠ 自然成長（`playerViewWithGrowth`）も素質がそのまま透けるので、ここでは足さない。
      //    自軍の選手はリーグのビュー（`projectLeague` の `roster`）側で出る
      return {
        ...visible,
        ...currentPlayerStats(l, teamName, p, statistics),
        ...watchMark(teamWatch, p),
        ...freeSignedMark(l, p),
        // CPU球団がトレードで付ける値段（監督の見る目をかける前）。画面は目安の段と釣り合いに使う。
        // ⚠ CPU球団の選手は**その球団の事情こみ**（`createTradeJudge` の `valueOf` の第2引数）。
        //    参加者の球団は素の値段（CPUはもらう選手に事情を掛けない）
        tradeValue: judge.valueOf(p, isMemberTeam ? null : teamName),
        // 事情を抜いた値段。CPU球団の選手を何人かまとめてもらうときは、画面が
        // まとめて抜けた穴の上乗せ（`tradeSearch.js` の `setTradeValues`）をこれに掛ける
        // ⚠ 自由契約の印（受け取るときだけ1）は掛けない（CPU が出すときはふつうの値段。監査 2026-12-02）
        ...(isMemberTeam ? {} : { tradeBase: judge.baseValueOf(p) }),
        // ⚠ **他球団の選手も、過去の年と通算を出すこと**。以前は今季しか
        //    載せていなかったので、CPU球団の選手を開くと「成績が残っていない」
        //    ように見えた（記録はサーバーに揃っている）。通算成績の一覧も
        //    ここから読む（同じ数字を2通り持たない）。
        // ⚠ 場面別（`splits`）は**外す**。打者×投手の組み合わせで大きく、
        //    12球団ぶんを索引に積むと実測2.5MB（外せば0.8MB）。今季のぶんは
        //    下の `publicSplits` に別に載せてあり、画面が今季の期間へ重ねる。
        // 年ごとの能力・年齢・所属（選手の詳細の「年ごとの推移」）
        years: playerYears(l, teamName, p),
        periods: playerPeriods(l, teamName, p, statistics, {
          battery: false,
        }).map(
          // eslint-disable-next-line no-unused-vars
          ({ splits, battery, ...rest }) => rest,
        ),
        publicOnly: true,
        publicSplits: recordForPlayer(l, p, teamName)?.splits || null,
        publicPartial: !!statistics.season && !statistics.season.complete,
        publicSource: statistics.season?.complete
          ? '対人リーグ（プレーオフ込み・グランドCS除外）'
          : '今季の成績（記録を取り始める前を含む。場面別は取り始めた後だけ）',
      };
    }),
  };
}

function ownedPlayer(bundle, userId, id) {
  const l = bundle.league,
    member = l?.members.find((m) => m.userId === userId);
  requireOnline(member, '参加者ではありません', 403);
  const player = l.game.teams[member.teamName].players.find(
    (p) => String(p.id) === String(id),
  );
  requireOnline(player, '選手が見つかりません', 404);
  return { l, member, player };
}
export function projectPlayerInfo(bundle, userId, id, context) {
  const { l, member, player } = ownedPlayer(bundle, userId, id);
  return {
    id: player.id,
    name: player.name,
    revision: l.revision,
    periods: playerPeriods(
      l,
      member.teamName,
      player,
      context || statisticsContext(l),
    ),
    years: playerYears(l, member.teamName, player),
  };
}
/** 試合一覧の1ページの数（画面の既定） */
const GAMES_PAGE = 6;
/**
 * 1回で返せる数の上限。⚠ アプリのホームは連勝・対戦成績のために自球団の今季の試合を読むが、
 *    6試合ずつ最大8回に分けて順に読んでおり、紙面が出るまで待たされた。1シーズン（自球団）が入る数にする
 */
const GAMES_PAGE_MAX = 200;
export function projectGames(
  bundle,
  userId,
  { year, page = 0, scope = 'own', size = GAMES_PAGE } = {},
) {
  const l = bundle.league,
    member = l?.members.find((m) => m.userId === userId);
  requireOnline(member, '参加者ではありません', 403);
  year = Number(year || l.season.year);
  page = Number(page);
  size = Number(size);
  requireOnline(
    Number.isSafeInteger(year) &&
      year > 0 &&
      Number.isSafeInteger(page) &&
      page >= 0 &&
      Number.isSafeInteger(size) &&
      size >= 1 &&
      size <= GAMES_PAGE_MAX &&
      ['own', 'league'].includes(scope),
    '試合一覧の指定が不正です',
  );
  const games = new Map();
  if (year === l.season.year)
    for (const game of l.season.results)
      games.set(String(game.gameId), gameSummary(game));
  for (const game of Object.values(l.records?.seasons?.[year]?.games || {}))
    games.set(String(game.gameId), gameSummary(game));
  const all = [...games.values()]
    .filter(
      (g) =>
        scope === 'league' ||
        g.home === member.teamName ||
        g.away === member.teamName,
    )
    .sort(
      (a, b) =>
        b.date.month - a.date.month ||
        b.date.day - a.date.day ||
        b.gameId - a.gameId,
    );
  return {
    year,
    page,
    count: all.length,
    size,
    games: all.slice(page * size, page * size + size),
  };
}
export function projectGameInfo(bundle, userId, id, year) {
  const l = bundle.league;
  requireOnline(
    l?.members.some((m) => m.userId === userId),
    '参加者ではありません',
    403,
  );
  requireOnline(
    Number.isSafeInteger(Number(id)) && Number(id) > 0,
    '試合の指定が不正です',
  );
  year = Number(year || l.season.year);
  requireOnline(Number.isSafeInteger(year) && year > 0, '年度の指定が不正です');
  const game = storedGame(l, id, year);
  requireOnline(game, '試合記録が見つかりません', 404);
  const result = structuredClone(slimGame(game));
  // 状況の数字（「動きで見る」の得点圏打率・この投手との対戦。先方 Issue #17）。その年の前の試合をさかのぼって数える
  //（保存はしない。`src/online/look/situational.js`）
  const situational = situationalBefore(l.records?.seasons?.[year]?.games, game);
  if (situational) result.situational = situational;
  // 背番号（「動きで見る」で打者・走者の背中に描く。先方 Issue #21）。記録には持たず、いまの名簿から引く
  //（保存は変わらない。移籍・引退した人は載らないだけ）。`{ 選手の id: 背番号 }`
  const numbers = {};
  for (const name of Object.keys(game.teams || {}))
    for (const p of l.game?.teams?.[name]?.players || []) if (Number.isInteger(p.number)) numbers[p.id] = p.number;
  const inBox = new Set(Object.values(game.teams || {}).flatMap((list) => (list || []).map((e) => e.id)));
  for (const id of Object.keys(numbers)) if (!inBox.has(id) && !inBox.has(Number(id))) delete numbers[id];
  if (Object.keys(numbers).length) result.numbers = numbers;
  if (result.replay?.appliedPlans) {
    const ownTeam = l.members.find((m) => m.userId === userId).teamName;
    result.replay.appliedPlan = result.replay.appliedPlans[ownTeam] || null;
    result.replay.appliedTeam = ownTeam;
    delete result.replay.appliedPlans;
  }
  return result;
}

/**
 * 取引の記録（トレード・退団・入団）。新しい順。`year` で年度、`team` で球団（内部名）を絞る。
 * ⚠ 記録はリーグの芯（`league.transactions`）にある。世界も記録も読まない（軽い読みで足りる）
 */
export function projectTransactions(bundle, userId, { year, team } = {}) {
  const l = bundle.league;
  requireOnline(
    l?.members.some((m) => m.userId === userId),
    '参加者ではありません',
    403,
  );
  const list = l.transactions || [];
  const years = [...new Set(list.map((t) => t.year).filter((y) => y != null))].sort(
    (a, b) => b - a,
  );
  const wanted = year === undefined || year === '' ? null : Number(year);
  requireOnline(wanted === null || Number.isSafeInteger(wanted), '年度の指定が不正です');
  return {
    years,
    items: list.filter(
      (t) =>
        (wanted === null || t.year === wanted) && (!team || (t.teams || []).includes(team)),
    ),
  };
}
