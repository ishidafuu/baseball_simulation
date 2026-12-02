import { rosterGroup } from '../utils/constants.js';
import {
  TRADE_SLOTS,
  BULLPEN_SIZE,
  rosterTops,
  squadStrength,
  needOfDrop,
  playerDrops,
  fielderAssignment,
  pitchingStaff,
  tradeCandidates,
  surplusPlayers,
} from './tradeSearch.js';
import { PLAYER_GROUPS } from './playerColumns.js';

// ============================================================
// 相手球団の考えていること（「外野が弱い」「投手が余っている」）。
//
// ⚠ いしだ 2026-11-13「外野が欲しいのに内野を提案されたり。相手の考えていることを
//    表示するのはどうでしょう？例えば、外野が足りない、投手が余ってるなど、そして
//    総合点と余剰、不足、成績などから判断する」。CPUの判断を直したのが先
//    （`server/tradeJudge.mjs`）で、ここはそれを**見せる**ところ。
//
// 【CPUの判断と同じ測り方にすること】出す「弱い・余っている」は言葉の飾りではなく、
// CPUが実際に使っている2つの仕掛けそのもの。
//   ① 戦力の開き … CPUは「提案した側の伸び − 自分の伸び」が決まり（`gapLimit`）を
//      超える交換を断る（`tradeStrengthGap`）。弱い持ち場を埋める選手をもらうと
//      自分の伸びが大きくなるので、同じ値段でも通りやすくなる。
//      → 弱い持ち場は**持ち場ごとの一番手の力**（`rosterTops`）をリーグで順位づけて出す。
//   ② 出し渋り … 1人抜けたときに球団の持ち場の力の合計（`squadStrength`）が
//      どれだけ落ちるか。落差が大きいほど値段に上乗せが乗る（最大 +`NEED_LIMIT`。
//      サーバーの `needOf` と同じ式 `needOfDrop`）。落差が無い選手＝余り。
//
// ⚠ **「欲しい」を値段の話にしないこと**。CPUは**もらう**選手には事情の上乗せを
//    掛けない（`tradeJudge.mjs` の注。掛けると足りない持ち場へ弱い選手を押し込める）。
//    弱い持ち場が効くのは①の方だけなので、画面の文もそう書く。
// ⚠ **人数を目標（`ONLINE_ROSTER_TARGETS`）と比べて「足りない」と言わないこと**。
//    初期セットの名簿は外野が4〜6人で目標7人なので、12球団すべてが
//    「外野が足りない」になり、球団ごとの事情が消える（実測 48/48）。
//    リーグの中の順位で見れば球団ごとに違う（＝CPUの判断と同じ見方）。
// ⚠ 落差（`playerDrops`。サーバーの `needOf` と同じ関数）は名簿の人数ぶん `squadStrength` を呼ぶ（25人なら26回）。
//    **相手1球団だけ**に使うこと（12球団ぶんを毎回数えると画面が重い）。
// ============================================================

/**
 * 抜けても穴が空かない（＝出しやすい）選手。
 * ⚠ **CPUの上乗せが等倍になる条件そのものにすること**（`needOf` が1）。
 *    「落差が `DROP_SCALE` の1割まで」のような独自の線を引くと、画面が
 *    「出しやすい3人」と言っているのにCPUは上乗せを乗せている、という食い違いが出る
 *    （実測で1人ずれた。`online-trade-check` の③''が落ちる）
 */
export const isSpareDrop = (drop) => needOfDrop(drop) === 1;
/** 弱い持ち場とみなす順位（読めた球団の下から3分の1） */
export const WEAK_RANK = 2 / 3;
/** 出す「弱い持ち場」の数 */
export const WEAK_SHOWN = 3;

/**
 * 相手球団の事情。
 * @param roster 相手の名簿
 * @param others ほかの球団の名簿 `{球団名: roster}`（読めた球団だけでよい。自球団も入れる）
 * @returns `{ slots, weak, spares, strength, strengthRank, teams }`
 *   - `slots` … 持ち場ごとに `{ slot, holder, score, rank, teams, weak }`（弱い順）
 *   - `weak` … 弱い持ち場（上から `WEAK_SHOWN` 個まで）
 *   - `spares` … 括りごとの余り `{ id, label, spare, count, hurt, factor }`（余りの多い順）
 *   - `strength` / `strengthRank` / `teams` … 球団の力の合計（`squadStrength`）とその順位
 */
export function teamThoughts(roster, others = {}) {
  const all = roster || [];
  if (!all.length) return null;
  const rivals = Object.values(others).map((r) => ({
    tops: rosterTops(r || []),
    strength: squadStrength(r || []),
  }));
  const teams = rivals.length + 1;
  const slots = rankSlots(all, rivals);
  // 余り: 抜けても持ち場の力の合計がほとんど落ちない選手
  const { full, drops: dropOf } = playerDrops(all);
  const spares = PLAYER_GROUPS.map(({ id, label }) => {
    const players = all.filter((p) => rosterGroup(p.position) === id);
    const drops = players.map((p) => dropOf.get(p.id) || 0).sort((a, b) => b - a);
    return {
      id,
      label,
      count: players.length,
      spare: drops.filter(isSpareDrop).length,
      hurt: drops[0] || 0,
      factor: needOfDrop(drops[0] || 0),
    };
  }).sort((a, b) => b.spare - a.spare);
  return {
    slots,
    weak: slots.filter((s) => s.weak).slice(0, WEAK_SHOWN),
    spares,
    strength: full,
    strengthRank: 1 + rivals.filter((t) => t.strength > full).length,
    teams,
  };
}

/**
 * 持ち場ごとの一番手の順位（弱い順）。`teamThoughts` と `leagueWeakSlots` で同じ数え方にする。
 * @param rivals ほかの球団の `{ tops: rosterTops(名簿) }`
 */
function rankSlots(all, rivals) {
  const tops = rosterTops(all);
  const teams = rivals.length + 1;
  return TRADE_SLOTS.map((slot) => {
    const score = tops[slot.key]?.score ?? 0;
    const rank =
      1 + rivals.filter((t) => (t.tops[slot.key]?.score ?? 0) > score).length;
    return {
      slot,
      holder: tops[slot.key]?.holder || null,
      score,
      rank,
      teams,
      weak: rank > teams * WEAK_RANK,
    };
  }).sort((a, b) => b.rank - a.rank || a.score - b.score);
}

/**
 * 相手の考えていること（1〜2文）。⚠ 「弱い持ち場の選手を高く買う」と書かないこと
 * （CPUはもらう選手に事情の上乗せを掛けない。効くのは戦力の開きの方）。
 */
export function thoughtsText(thoughts, name) {
  if (!thoughts) return '';
  const { weak, spares, strengthRank, teams } = thoughts;
  const head = `${name}の戦力は${teams}球団中${strengthRank}位。`;
  const want = weak.length
    ? `${weak.map((w) => w.slot.label).join('・')}が弱く（${weak[0].slot.label}は${weak[0].rank}位）、ここを埋める選手をもらうと戦力が上がるので、同じ値段でも交換が通りやすい。`
    : 'リーグの下位3分の1に入る持ち場は無い（もらう選手が今の一番手より強ければ、どの持ち場でも戦力は上がる）。';
  const rich = spares[0]?.spare
    ? `${spares[0].label}は${spares[0].spare}人が「1人だけなら抜けても穴が空かない」ので出しやすい（何人かまとめて求めると、まとめて空く穴の分の上乗せが乗ることがある）。`
    : '抜けても穴が空かない選手は居ないので、どの選手も出し渋る。';
  return `${head}${want}${rich}`;
}

/** 上乗せを％で（「+12%」）。`NEED_LIMIT` が上限 */
export const factorText = (factor) =>
  `+${Math.round(((factor ?? 1) - 1) * 100)}%`;

// ============================================================
// 補強から探す（PC）の候補に付ける「その球団での立場」と「相手が欲しい持ち場」（要望 #11）。
//
// ⚠ **画面用に別の式を作らないこと**。立場は CPU の値段（`server/tradeJudge.mjs`）も見ている
//    名簿からの推定（`fielderAssignment`・`pitchingStaff`）、出し渋りは CPU が値段に掛ける倍率の
//    上限（その選手だけが抜けて何も入らないとき。`playerDrops` → `needOfDrop`。`isSpareDrop` と同じ線。
//    実際の交換では、もらう選手が入った後の名簿で測るので小さくなりうる。要望 #12 案A）、欲しい持ち場は
//    `teamThoughts` の弱い持ち場と同じ順位（`rankSlots`）で出す。
// ⚠ 他球団の起用（打順）は読めないので、**名簿から推定する**（CPU の値段と同じ見方）。
// ⚠ アプリの `TradeSearch.kt` には写していない（PC の Web だけの表示）。ここでは `tradeSearch.js` の式を変えない
//    （#11 のとき。その後 #12 で `needFactors` に交換の後の名簿 `incoming` が足された）。
// ============================================================

/** 候補の立場 */
export const ROLE_LABELS = { main: '主力', backup: '控え', spare: '余り' };

/**
 * 名簿から推定した、選手ごとの立場（`Map<id, 'main'|'backup'|'spare'>`）。
 *   - 主力 … 守備位置ごとの一番手（`fielderAssignment`）・先発ローテ・抑え（`pitchingStaff` の救援の先頭）
 *   - 控え … 主力を除いた野手を同じやり方で守備位置に当てた二番手・主な中継ぎ（抑えの次の `BULLPEN_SIZE` 人）
 *   - 余り … それ以外（登録を外れた選手も）
 */
export function rosterRoles(roster) {
  const all = roster || [];
  const roles = new Map();
  const set = (p, role) => p && !roles.has(p.id) && roles.set(p.id, role);
  for (const { holder } of Object.values(fielderAssignment(all))) set(holder, 'main');
  const { rotation, pen } = pitchingStaff(all);
  for (const p of rotation) set(p, 'main');
  set(pen[0], 'main');
  // 二番手: 主力を抜いた名簿で、もう一度1人1か所で当てる
  const rest = all.filter((p) => !roles.has(p.id));
  for (const { holder } of Object.values(fielderAssignment(rest))) set(holder, 'backup');
  for (const p of pen.slice(1, 1 + BULLPEN_SIZE)) set(p, 'backup');
  for (const p of all) set(p, 'spare');
  return roles;
}

// 名簿は読み直すまで同じ配列なので、配列ごとに覚える（落差は1球団で `squadStrength` を人数ぶん呼ぶ）
const rolesMemo = new WeakMap();
const dropsMemo = new WeakMap();
const memo = (cache, roster, make) => {
  if (!cache.has(roster)) cache.set(roster, make(roster));
  return cache.get(roster);
};

/**
 * CPU 球団がその選手を出すときの出し渋り（その選手だけが抜けて何も入らないときの倍率＝実際の上乗せの上限）。
 * @returns `{ spare: boolean, factor: number }`（`spare` は上乗せが等倍＝出しやすい）
 */
export function dropOfPlayer(roster, playerId) {
  const { drops } = memo(dropsMemo, roster, playerDrops);
  const drop = drops.get(playerId) || 0;
  return { spare: isSpareDrop(drop), factor: needOfDrop(drop) };
}

/**
 * リーグ全球団の弱い持ち場（`teamThoughts` の `weak` と同じ順位・同じ線）。
 * ⚠ **全球団を読み終えるまでは null**（読めていない球団を混ぜた順位で「弱い持ち場なし」と出さない）。
 * @param rosters `{球団名: 名簿}`（自球団も入れる）
 * @param total リーグの球団数
 * @returns `{球団名: [{ slot, rank, teams }]}` または null
 */
export function leagueWeakSlots(rosters, total) {
  const names = Object.keys(rosters);
  if (!names.length || names.length < total) return null;
  const tops = Object.fromEntries(names.map((n) => [n, { tops: rosterTops(rosters[n] || []) }]));
  return Object.fromEntries(
    names.map((name) => [
      name,
      rankSlots(
        rosters[name] || [],
        names.filter((n) => n !== name).map((n) => tops[n]),
      )
        .filter((s) => s.weak)
        .slice(0, WEAK_SHOWN),
    ]),
  );
}

/** 候補の絞り込み（立場・年齢・球団）。型の絞り込み（`TRADE_FILTERS`）と組み合わせる */
export const ROLE_FILTERS = [
  { key: '', label: 'すべて' },
  { key: 'notMain', label: '主力を除く', test: (role) => role !== 'main' },
  { key: 'spare', label: '余りだけ', test: (role) => role === 'spare' },
];
export const AGE_FILTERS = [
  { key: '', label: 'すべて' },
  { key: '25', label: '25歳以下', max: 25 },
  { key: '30', label: '30歳以下', max: 30 },
];
export const OWNER_FILTERS = [
  { key: '', label: 'すべて' },
  { key: 'cpu', label: 'CPU球団だけ', human: false },
  { key: 'human', label: '人の球団だけ', human: true },
];
/** 候補の上限（絞り込んだ後に数える） */
export const CANDIDATE_LIMIT = 30;

const pick = (list, key) => list.find((f) => f.key === key) || list[0];

/**
 * 補強から探すの候補（`tradeCandidates` に立場・出し渋り・相手が欲しい持ち場を足し、絞り込んでから上限で切る）。
 * @param opts.filter 型の絞り込み（`TRADE_FILTERS` の1つ か null）
 * @param opts.role / opts.age / opts.owner 各絞り込みの key
 * @param opts.humans 人の球団の名前の Set
 * @param opts.weak `leagueWeakSlots` の答え（読み込み中は null）
 * @returns `{ rows, total }`。`total` は絞り込んだ後・上限で切る前の人数。
 *   各行に `role`・`human`・`drop`（CPU 球団だけ）・`wants`（読み込み中は null）
 */
export function searchCandidates(slot, mine, usage, others, opts = {}) {
  const { filter = null, humans = new Set(), weak = null } = opts;
  const role = pick(ROLE_FILTERS, opts.role || '');
  const age = pick(AGE_FILTERS, opts.age || '');
  const owner = pick(OWNER_FILTERS, opts.owner || '');
  const surplus = weak ? surplusPlayers(mine, usage, others) : [];
  const offerable = (team, key) =>
    surplus.some((e) => e.slot.key === key && e.wantedBy.includes(team));
  const matched = tradeCandidates(slot, mine, usage, others, filter)
    .map((c) => ({
      ...c,
      role: memo(rolesMemo, others[c.team], rosterRoles).get(c.player.id) || 'spare',
      human: humans.has(c.team),
    }))
    .filter(
      (c) =>
        (!role.test || role.test(c.role)) &&
        (age.max == null || (c.player.age ?? 99) <= age.max) &&
        (owner.human == null || owner.human === c.human),
    );
  const rows = matched
    .slice(0, opts.limit ?? CANDIDATE_LIMIT)
    .map((c) => ({
      ...c,
      // ⚠ 人の球団には出さない（人が何を出し渋るかは測れない）
      drop: c.human ? null : dropOfPlayer(others[c.team], c.player.id),
      wants: weak
        ? (weak[c.team] || []).map((w) => ({ ...w, offer: offerable(c.team, w.slot.key) }))
        : null,
    }));
  return { rows, total: matched.length };
}
