// ============================================================
// 自由契約の選手（シーズン中の獲得。先方要望 #18）。
//
// 【流れ】
//   - 公式戦の間（月〜金。手続き・オフは不可）、人の球団は手続きの画面の「自由契約の選手」から
//     1人を申し込む（`claimFreeAgent`。世界は読まない。芯の一覧 `league.freeAgents` で確かめる）。
//   - 申し込みは次の定期進行（`advanceLeagueDay` の頭）でまとめて決める（`resolveFreeAgents`）。
//     同じ選手に重なったら、前年の順位が下の球団（1年目は今の順位の下から）。人の球団を先に決め、
//     残った選手から CPU 球団が人数の足りないときだけ1人取る。
//   - 獲った選手は、その年はトレードの価値が無い（`freeSignedYear`。`tradeJudge.mjs` の `valueOf`）。
//
// ⚠ 対象は**解雇された元プロ**（`previousTeam` のある選手）だけ。大学卒業生・高卒の不指名者は
//    ほかの進路に進んでいる前提で出さない（今どおり翌年のトライアウトにだけ出る）。
// ⚠ 一覧は**芯に置く**（`league.freeAgents`）。プール（`releasedPlayersPool`）は世界の部分にあり、
//    画面を作るたびに世界を読むと重い（`server/storage/snapshotParts.mjs`）。世界を読んだ定期進行で作り直す。
// ⚠ 一人用は変えない（このファイルはオンラインだけ）。
// ============================================================
import { TEAMS_DATA, releasedPlayersPool } from '../src/teams-data.js';
import {
  ROSTER_LIMIT,
  ROSTER_STANDARD,
  ONLINE_ROSTER_TARGETS,
  requireOnline,
} from '../src/online/shared.js';
import { rosterGroup, rosterCounts, ABILITY_CAP } from '../src/utils/constants.js';
import { getVelocityCap } from '../src/utils/physics.js';
import { pushInbox, recordTransaction, moveOf, teamLabelIn } from './social.mjs';
import { tradeValueOf } from './tradeValue.mjs';
import { hashSeed } from '../src/game/rng.js';

/** 試合を組むのに要る投手の数（先発ローテ5人＋救援3人）。これより少ない CPU 球団は補う */
export const CPU_PITCHER_MIN = 8;
/** 試合を組むのに要る野手の数（捕手を含む） */
export const CPU_FIELDER_MIN = 8;
/** 名簿が標準（`ROSTER_STANDARD`）よりこの人数以上少ない CPU 球団は補う */
export const CPU_SHORT_BY = 3;

/** 対象の選手か（解雇された元プロ） */
export const isFreeAgentTarget = (p) => !!p?.previousTeam;

/**
 * 申し込める期間か。公式戦がまだ残っていて、手続きの最中でない（オフ・ストーブリーグ・キャンプは不可）。
 * ⚠ 申し込みの命令と、定期進行での決定の両方がこれを見る
 */
export function freeAgentWindowOpen(league) {
  if (league.phase) return false;
  return (league.season?.schedule || []).some(
    (g) => g.phase === 'regular_season' && !g.result,
  );
}

/**
 * JST の週（月曜はじまり）の印。「週に1人まで」を数える。
 * ⚠ オンラインのシーズンは月〜金の1週間なので、実際には「その年のシーズンに1人まで」になる
 */
export function jstWeekKey(now) {
  const jst = new Date(new Date(now).getTime() + 9 * 3600000);
  const back = (jst.getUTCDay() + 6) % 7;
  return new Date(
    Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth(), jst.getUTCDate() - back),
  )
    .toISOString()
    .slice(0, 10);
}

/**
 * 自分で解雇した選手か。⚠ 解雇は年の終わり（契約更改）なので、次の年のシーズンでは
 * `releasedYear` が1つ前になる。「その年は獲れない」は**直前の契約更改で出した選手**として数える
 */
export const releasedByOwn = (p, teamName, year) =>
  p.previousTeam === teamName && (p.releasedYear ?? -Infinity) >= year - 1;

/** その年に自由契約で獲った選手か（トレードの価値が無い） */
export const freeSignedIn = (p, year) => p?.freeSignedYear != null && p.freeSignedYear === year;

/** 芯に置く一覧の1人ぶん（画面の表に要る能力と前の所属だけ。経歴・成績・素質は載せない） */
const slimOf = (p) => ({
  id: p.id,
  name: p.name,
  age: p.age,
  position: p.position,
  isTwoWay: p.isTwoWay || undefined,
  batting: p.batting,
  pitching: p.pitching,
  fielding: p.fielding,
  physical: p.physical,
  catching: p.catching,
  personality: p.personality,
  positionFitness: p.positionFitness,
  battingStance: p.battingStance,
  previousTeam: p.previousTeam,
  releasedYear: p.releasedYear,
  attemptsInPool: p.attemptsInPool || 0,
});

/**
 * 芯に置く一覧を作り直す（世界を読んでいる間に呼ぶ）。期間の外は消す（芯を軽く保つ）。
 * ⚠ 一覧は**画面と申し込みの確かめのため**。決めるときはプール（世界）を見直す
 */
export function refreshFreeAgentList(league) {
  if (!freeAgentWindowOpen(league)) {
    delete league.freeAgents;
    return;
  }
  league.freeAgents = {
    year: league.season.year,
    players: releasedPlayersPool.filter(isFreeAgentTarget).map(slimOf),
  };
}

const memberOf = (league, userId) => {
  const member = (league.members || []).find((m) => m.userId === userId);
  requireOnline(member, '参加者ではありません', 403);
  return member;
};

/**
 * 申し込み・取り下げ（`payload.playerId`、取り下げは `payload.withdraw: true`）。
 * ⚠ 世界は読まない（芯の一覧と名簿で確かめる）。決めるのは次の定期進行
 */
export function claimFreeAgent(league, userId, payload, now) {
  const member = memberOf(league, userId);
  const teamName = member.teamName;
  const claims = (league.freeAgentClaims = league.freeAgentClaims || []);
  const mine = claims.findIndex((c) => c.team === teamName);
  if (payload?.withdraw) {
    requireOnline(mine >= 0, '申し込みはありません', 409);
    claims.splice(mine, 1);
    return { withdrawn: true };
  }
  requireOnline(freeAgentWindowOpen(league), '自由契約の選手は、公式戦の間だけ申し込めます', 409);
  // ⚠ 初期メンバーの入れ替えを待っている球団は、次のキャンプで名簿が丸ごと置き換わる
  requireOnline(!member.packSeed, '初期メンバーへ入れ替わるまでは申し込めません', 409);
  const id = Number(payload?.playerId);
  const year = league.season.year;
  const target = (league.freeAgents?.players || []).find((p) => p.id === id);
  requireOnline(target, 'その選手は獲得できません（ほかの球団に入ったか、一覧が古い）', 409);
  requireOnline(!releasedByOwn(target, teamName, year), '自分で解雇した選手は、その年は獲れません', 409);
  requireOnline(
    league.freeAgentSigned?.[teamName] !== jstWeekKey(now),
    '今週はもう1人獲得しています（週に1人まで）',
    409,
  );
  const roster = league.game?.teams?.[teamName]?.players || [];
  requireOnline(roster.length < ROSTER_LIMIT, `名簿が上限（${ROSTER_LIMIT}人）なので獲得できません`, 409);
  const claim = { team: teamName, userId, playerId: id, name: target.name, at: now };
  // 申し込みは1球団に1つ（出し直すと差し替え）
  if (mine >= 0) claims[mine] = claim;
  else claims.push(claim);
  return { claimed: id };
}

/**
 * 球団の優先の並び（先頭ほど先に取る）。**前年の順位が下の球団から**、1年目は今の順位の下から。
 * 同じ勝率は球団名で
 */
export function freeAgentPriority(league) {
  const standings = league.history?.at(-1)?.standings || league.season?.standings || [];
  const rate = new Map(standings.map((s) => [s.team, s.winRate ?? 0]));
  return [...(league.season?.settings?.teamNames || [])].sort(
    (a, b) => (rate.get(a) ?? -1) - (rate.get(b) ?? -1) || (a < b ? -1 : 1),
  );
}

/** 捕手の良さ（年度更新の後の捕手の補充と同じ物差し） */
export const catcherScore = (p) =>
  (p.fielding?.defense || 0) + (p.catching?.lead ?? 30) + (p.batting?.meet || 0) * 0.5;

/**
 * プールの選手を球団に入れる（入団の履歴・取引の記録）。⚠ 呼ぶ側が打順・投手起用を組み直す
 * @param from 取引の記録の「どこから」（外の球団から来たとき。無ければ前の所属）
 */
export function signPooledPlayer(league, teamName, pooled, now, { from = null, freeSigned = false } = {}) {
  const at = releasedPlayersPool.indexOf(pooled);
  if (at >= 0) releasedPlayersPool.splice(at, 1);
  const player = { ...pooled, isStarter: false, battingOrder: 0 };
  if (freeSigned) player.freeSignedYear = league.season.year;
  // プールの間の印は球団に入ったら要らない（捕手の補充の道でも消す。トライアウトの道と同じ。監査 2026-12-02）
  delete player.selfTrained;
  player.careerHistory = [
    ...(player.careerHistory || []),
    { type: 'independent', year: league.season.year, label: teamName },
  ];
  TEAMS_DATA[teamName].players.push(player);
  recordTransaction(
    league,
    { kind: 'signing', teams: [teamName], moves: [moveOf(player, from || player.previousTeam || null, teamName)] },
    now,
  );
  return player;
}

/**
 * CPU 球団が足りない持ち場（無ければ null）。試合を組むのに足りない順に見る。
 * - 捕手が0人 → 捕手
 * - 野手が8人未満 → 目標より少ない野手の区分
 * - 投手が8人未満 → 投手
 * - 名簿が標準より3人以上少ない → 目標からいちばん足りない区分
 */
export function cpuNeedOf(players) {
  const counts = rosterCounts(players);
  const fielders = players.length - counts.pitcher;
  const shortOf = (group) => (ONLINE_ROSTER_TARGETS[group] || 0) - (counts[group] || 0);
  const worstFielder = () =>
    ['catcher', 'infielder', 'outfielder'].sort((a, b) => shortOf(b) - shortOf(a))[0];
  if (counts.catcher === 0) return 'catcher';
  if (fielders < CPU_FIELDER_MIN) return worstFielder();
  if (counts.pitcher < CPU_PITCHER_MIN) return 'pitcher';
  if (players.length <= ROSTER_STANDARD - CPU_SHORT_BY)
    return Object.keys(ONLINE_ROSTER_TARGETS).sort((a, b) => shortOf(b) - shortOf(a))[0];
  return null;
}

/** 区分の中でいちばん良い選手（捕手は捕手の物差し、ほかは素質の値段） */
export function bestFor(group, pool) {
  const score = group === 'catcher' ? catcherScore : tradeValueOf;
  return pool
    .filter((p) => rosterGroup(p.position) === group)
    .map((p) => ({ p, s: score(p) }))
    .sort((a, b) => b.s - a.s || a.p.id - b.p.id)[0]?.p || null;
}

/**
 * 申し込みと CPU の補充を決める（定期進行の頭。世界を読んだ後）。
 * @param onSigned 獲った球団名を受ける（打順・投手起用の組み直し。`refreshTeamPlan`）
 * @returns 獲った `{ team, player, cpu }` の一覧
 */
export function resolveFreeAgents(league, now, { onSigned = () => {} } = {}) {
  const claims = league.freeAgentClaims || [];
  const open = freeAgentWindowOpen(league);
  const year = league.season.year;
  const week = jstWeekKey(now);
  const signed = [];
  const tell = (claim, text, ok) =>
    pushInbox(league, claim.userId, { type: ok ? 'freeAgentSigned' : 'freeAgentMissed', text }, now);
  const humans = new Set((league.members || []).map((m) => m.teamName));
  // ⚠ おるすばん中の人の球団は、CPUと同じく監督が補う（いしだ 2026-12-03「おるすばんは、監督が
  //    最適と思う行動をしたらいい」）。人数が足りないときだけ・人の申し込みの後で、が CPU と同じ
  const away = new Set((league.members || []).filter((m) => m.away).map((m) => m.teamName));
  const order = freeAgentPriority(league);
  const rank = new Map(order.map((t, i) => [t, i]));
  // 人の球団の申し込み（優先の並びで1つずつ）
  const pending = [...claims].sort((a, b) => (rank.get(a.team) ?? 99) - (rank.get(b.team) ?? 99));
  const taken = new Map();
  for (const claim of pending) {
    const team = TEAMS_DATA[claim.team];
    const pooled = releasedPlayersPool.find((p) => p.id === claim.playerId && isFreeAgentTarget(p));
    const member = (league.members || []).find((m) => m.teamName === claim.team);
    let reason = null;
    if (!open) reason = '公式戦が終わったため';
    else if (!member || member.userId !== claim.userId) reason = '球団の持ち主が変わったため';
    else if (!team) reason = '球団が見つからないため';
    else if (taken.has(claim.playerId))
      reason = `${teamLabelIn(league, taken.get(claim.playerId))}が先に獲得したため（前年の順位が下の球団が優先）`;
    else if (!pooled) reason = 'その選手がもう自由契約ではないため';
    else if (releasedByOwn(pooled, claim.team, year)) reason = '自分で解雇した選手のため';
    else if (league.freeAgentSigned?.[claim.team] === week) reason = '今週はもう1人獲得しているため';
    else if (team.players.length >= ROSTER_LIMIT) reason = `名簿が上限（${ROSTER_LIMIT}人）のため`;
    if (reason) {
      tell(claim, `自由契約の${claim.name}は獲得できませんでした（${reason}）`, false);
      continue;
    }
    const player = signPooledPlayer(league, claim.team, pooled, now, { freeSigned: true });
    taken.set(claim.playerId, claim.team);
    (league.freeAgentSigned = league.freeAgentSigned || {})[claim.team] = week;
    tell(claim, `自由契約の${player.name}を獲得しました（今季はトレードの価値がありません）`, true);
    signed.push({ team: claim.team, player, cpu: false });
    onSigned(claim.team);
  }
  league.freeAgentClaims = [];
  // CPU 球団（人数が足りないときだけ。人の球団の後で、残った選手から）
  if (open)
    for (const name of order) {
      if (humans.has(name) && !away.has(name)) continue;
      const team = TEAMS_DATA[name];
      if (!team || team.players.length >= ROSTER_LIMIT) continue;
      const need = cpuNeedOf(team.players);
      if (!need) continue;
      const best = bestFor(need, releasedPlayersPool.filter(isFreeAgentTarget));
      if (!best) continue;
      const player = signPooledPlayer(league, name, best, now, { freeSigned: true });
      signed.push({ team: name, player, cpu: true });
      if (away.has(name)) {
        const member = league.members.find((m) => m.teamName === name);
        pushInbox(
          league,
          member.userId,
          { type: 'freeAgentSigned', text: `おるすばんの間に、監督が人数の足りない所へ自由契約の${player.name}を獲得しました` },
          now,
        );
      }
      onSigned(name);
    }
  // 週の印は今週のぶんだけ残す
  if (league.freeAgentSigned)
    for (const [team, key] of Object.entries(league.freeAgentSigned))
      if (key !== week) delete league.freeAgentSigned[team];
  if (league.freeAgentSigned && !Object.keys(league.freeAgentSigned).length) delete league.freeAgentSigned;
  if (!league.freeAgentClaims.length) delete league.freeAgentClaims;
  return signed;
}

// ------------------------------------------------------------
// 年度替わりの自主トレ（オンラインだけ）
// ------------------------------------------------------------
/** 自主トレで伸びる人の条件: 年齢（加齢の後）とプロ意識 */
export const SELF_TRAIN_MAX_AGE = 27;
export const SELF_TRAIN_DISCIPLINE = 68;
/** 条件に合う人のうち伸びる割合 */
export const SELF_TRAIN_RATE = 0.5;
/** 1能力あたりの伸び（この範囲の整数） */
export const SELF_TRAIN_GAIN = [1, 3];
/** 伸ばす能力（トライアウトで出すときに衰える能力と同じ。`tryoutSystem.js` の decay） */
const SELF_TRAIN_KEYS = {
  fielder: [['batting', 'meet'], ['batting', 'power'], ['batting', 'eye'], ['physical', 'speed'], ['fielding', 'defense']],
  pitcher: [['pitching', 'control'], ['pitching', 'velocity'], ['pitching', 'stamina']],
};
// 天井。能力は上限99、球速は肩で決まる天井（`getVelocityCap`。キャンプ・自然成長と同じ）
const capOf = (p, key) => (key === 'velocity' ? getVelocityCap(p.physical?.arm || 50) : ABILITY_CAP);

/** 種で決まる 0〜1（同じ年・同じ選手は同じ結果。全体の乱数は引かない） */
const draw = (year, id, salt) => (hashSeed(`selfTrain:${year}:${id}:${salt}`) % 10000) / 10000;

/**
 * 年度替わりの自主トレ。プールの選手のうち、若くてプロ意識の高い人の一部が少し伸びる。
 * 伸びた人は `selfTrained`（その年）を持ち、トライアウトで受験者に出すときに衰えない
 * （`tryoutSystem.js` の decay）。画面は「自主トレ明け」の札を出す。
 * ⚠ 前の年の印は外す（毎年選び直す）
 * @returns 伸びた人数
 */
export function applySelfTraining(pool, year) {
  let count = 0;
  for (const p of pool) {
    delete p.selfTrained;
    if ((p.age || 99) > SELF_TRAIN_MAX_AGE) continue;
    if ((p.personality?.discipline ?? 0) < SELF_TRAIN_DISCIPLINE) continue;
    if (draw(year, p.id, 'pick') >= SELF_TRAIN_RATE) continue;
    const keys = SELF_TRAIN_KEYS[p.position === 'pitcher' ? 'pitcher' : 'fielder'];
    const [lo, hi] = SELF_TRAIN_GAIN;
    keys.forEach(([group, key], i) => {
      const value = p[group]?.[key];
      if (!Number.isFinite(value)) return;
      const gain = lo + Math.floor(draw(year, p.id, i) * (hi - lo + 1));
      // ⚠ 天井より上に居る人は下げない（伸ばさないだけ）
      p[group][key] = Math.max(value, Math.min(capOf(p, key), value + gain));
    });
    p.selfTrained = year;
    count += 1;
  }
  return count;
}
