// ============================================================
// 保存一式（bundle）を「芯」と「部分」に分けて持つ。
//
// 【なぜ】命令のたびに世界一式（並行世界の全球団・高校生の母集団・試合記録など。
//   開幕直後で展開後約53MB）を読み書きしており、編成を1つ保存するだけで数秒かかっていた。
//   ほとんどの命令が触るのはリーグの球団（12）と手続き・参加者だけなので、
//   めったに変わらない大きな部分を別に置き、要るときだけ読む。
//
// 【分け方】
//   芯（core）  … 下記以外すべて。リーグの球団（season.settings.teamNames）もここ
//   world       … リーグ外の球団・高校生の母集団（pools）・世界（world）・自由契約（released）
//   records     … 試合と選手の記録（league.records）。ビューを作るのに要るので軽い読みでも読む
//   backup      … 管理者の退避（bundle.backup）。退避・復元のときだけ
//   pastGames   … 終わった年（今季より前）の試合の記録（records.seasons[年].games）。
//                  1年で約22MB（展開後）増え、軽い読みでも毎回読んでいた（先方回答 F1）。
//                  records の中のその場所には印（`PAST_GAMES`）を置き、全体を読むときに戻す。
//                  軽い読みでは印を番人に差し替える（触ったら全体を読み直す）。
//                  世界を読む処理（`{ full: true }`）も、まずはここだけ読まない（`assembleWorld`）
//   games-<年>-<塊> … 今季（終わっていない年）の試合の記録を、試合 id 100 ごとの塊に分けたもの。
//                  試合の記録は1年目の終盤で約19MB（展開後）あり、1試合足すたびに記録まるごとを
//                  文字にして圧縮し直して上げていた（監査 2026-12-04 B3）。塊に分けると、変わった塊
//                  （その日の試合の入る1〜2個）だけ圧縮して上げればよい。records の中のその場所には
//                  印（`SEASON_GAMES`）と、保存の時に作った要約（`gamesDigest`。`server/seasonDigest.mjs`）を置く。
//                  軽い読みは塊を読まず、番人に要約を結び付ける（ビューと索引は要約で答える。監査23 判断2）。
//                  番人に触れたら塊まで読んでやり直す（`runWithLightRead` の 'light-games'）
//
// 【軽い読み（light）】芯と records だけ読み、world と backup は「触ったら印を付けて
//   止まる」番人（Proxy）に差し替える。命令やビュー作りが番人に触ったら、
//   保存側は**最初から全体を読み直してやり直す**（`NeedsFullWorld`）。印は例外を
//   握りつぶされても残るので、途中で catch されても取りこぼさない。
//   → どの命令が世界を読むかを書き並べなくても、正しさは崩れない（並べるのは速さのため）。
//
// ⚠ 元に戻せる形にすること。全体を読んだときは、分ける前と JSON で1文字も違わない
//    （キーの順も含む。球団の並びはシミュレーションの順に効く）。`online-parts-check`。
// ============================================================

// ⚠ 3: 終わった年の試合の記録を分けた形（pastGames）。2 の保存もそのまま読める。
//    上げたのは、この形を知らない古いコードに戻したとき、包みを読まずに断らせるため
//    （2 だと読めてしまい、印の文字列を試合の一覧として読む）
// ⚠ 4: 今季の試合結果の二重持ちを1つにした形（`SAME_AS_SCHEDULE`）。2・3 の保存もそのまま読める。
//    上げたのは、この形を知らない古いコードに戻したとき、印の文字列を試合結果として読ませないため
// ⚠ 5: 記録と試合の部分の数の行を詰め（`recordPacking.mjs`）、今季の試合を塊（`games-<年>-<塊>`）に
//    分けた形。2〜4 の保存もそのまま読める。上げたのは、この形を知らない古いコードに戻したとき、
//    詰めた行（配列）や印の文字列を成績・試合として読ませないため
export const SNAPSHOT_FORMAT = 5;
const READABLE_FORMATS = [2, 3, 4, 5];
/** 終わった年の試合の記録を別の部分へ出したあとに残す印 */
export const PAST_GAMES = '@pastGames';
/** 今季の試合の記録を塊（`games-<年>-<塊>`）へ出したあとに残す印 */
export const SEASON_GAMES = '@seasonGames';
/** 塊1つに入れる試合 id の幅 */
export const GAME_BLOCK_SIZE = 100;
const GAME_BLOCK_PREFIX = 'games-';
/** 今季の試合の塊の部分の名前か */
export const isGameBlockName = (name) => typeof name === 'string' && name.startsWith(GAME_BLOCK_PREFIX);
/**
 * 試合 id の入る塊。1 から始まる整数の id は 100 ごと、ほか（数でない id など）は 'x'。
 * ⚠ 整数の id（配列の添え字と同じ形）は、JS のオブジェクトでは入れた順に関係なく小さい順に並ぶ。
 *    塊ごとに入れ直しても並びは元と同じになる。数でない id は 'x' の塊に元の順のまま入れ、
 *    最後に入れる（元のオブジェクトでも整数の鍵の後ろに入れた順で並んでいる）
 */
function gameBlockOf(id) {
  if (!/^[1-9]\d{0,9}$/.test(id)) return 'x';
  const n = Number(id);
  return n < 2 ** 31 ? String(Math.floor((n - 1) / GAME_BLOCK_SIZE)) : 'x';
}
const gameBlockName = (year, block) => `${GAME_BLOCK_PREFIX}${year}-${block}`;
/** 塊の名前（'0'・'1'…・'x'）の並べ方: 数の小さい順、'x' は最後 */
const blockCompare = (x, y) => (x === y ? 0 : x === 'x' ? 1 : y === 'x' ? -1 : Number(x) - Number(y));
/**
 * 試合（id → 何か）を塊ごとに分ける（`[[塊, 試合の一部], …]`、塊の順）。元は変えない。
 * 記録の索引（`archiveIndex` の年ごとの試合）も同じ分け方で上げる（`SupabaseStore.createArchive`）
 */
export function gameBlocksOf(games) {
  const blocks = {};
  for (const id of Object.keys(games || {})) (blocks[gameBlockOf(id)] ||= {})[id] = games[id];
  return Object.entries(blocks).sort(([x], [y]) => blockCompare(x, y));
}
/** `gameBlocksOf` で分けたものを1つに戻す（`[[塊, 試合の一部], …]`。並びは塊の順に直す） */
export function joinGameBlocks(entries) {
  const games = {};
  for (const [, part] of [...entries].sort(([x], [y]) => blockCompare(x, y))) Object.assign(games, part);
  return games;
}

/**
 * 記録から、今季（印になっていない年）の試合の記録を塊に分けて抜き出す。元の記録は変えない。
 * 返す `blocks` は 部分の名前 → 試合（id → 箱）。試合が1つも無い年はそのまま（印にしない）
 */
export function splitSeasonGames(records) {
  if (!isObject(records?.seasons)) return { records, blocks: {} };
  const blocks = {};
  let seasons = null;
  for (const [key, season] of Object.entries(records.seasons)) {
    const games = season?.games;
    if (!isObject(games) || Array.isArray(games)) continue;
    const split = gameBlocksOf(games);
    if (!split.length) continue;
    for (const [block, part] of split) blocks[gameBlockName(key, block)] = part;
    seasons ||= { ...records.seasons };
    seasons[key] = { ...season, games: SEASON_GAMES };
  }
  return seasons ? { records: { ...records, seasons }, blocks } : { records, blocks };
}
/**
 * `splitSeasonGames` に、今季の試合の要約（`gamesDigest`。`server/seasonDigest.mjs`）を添えたもの。
 * 要約は印にした年の記録（写し）に置く。生きた記録には置かない（読むときに外す）
 */
export function splitSeasonGamesWithDigest(records, league) {
  const split = splitSeasonGames(records);
  if (split.records === records) return split;
  for (const [key, season] of Object.entries(split.records.seasons)) {
    const source = records.seasons[key];
    if (season?.games !== SEASON_GAMES || source?.games === SEASON_GAMES) continue;
    const digest = seasonDigestFor(league, source, source.games);
    if (digest) split.records.seasons[key] = { ...season, gamesDigest: digest };
  }
  return split;
}
/** 今季の塊の部分の名前か（その年の） */
const isBlockOfYear = (name, key) => {
  const prefix = gameBlockName(key, '');
  return name.startsWith(prefix) && /^(\d+|x)$/.test(name.slice(prefix.length));
};
/**
 * 塊の部分を、印の場所に戻す（記録はその場で書き換える）。`parts` の塊は詰めたままでも戻す。
 * `guardOf(年, 要約)` を渡すと、塊を読まなかった年は番人にする（`assembleLight`）。要約は外す
 */
function restoreSeasonGames(records, parts, guardOf = null) {
  for (const [key, season] of Object.entries(records?.seasons || {})) {
    if (season?.games !== SEASON_GAMES) continue;
    const digest = season.gamesDigest;
    delete season.gamesDigest;
    const entries = Object.keys(parts || {})
      .filter((name) => isBlockOfYear(name, key))
      .map((name) => [name.slice(gameBlockName(key, '').length), unpackGamesPart(parts[name])]);
    if (!entries.length && guardOf) {
      season.games = guardOf(key, digest);
      continue;
    }
    if (!entries.length) throw new Error(`今季（${key}）の試合の記録が見つかりません`);
    season.games = joinGameBlocks(entries);
  }
  return records;
}
/**
 * 軽い読みで今季の試合を読まずに保存したとき、前の塊の参照をそのまま使う部分か
 * （`inspect` の返す `keepBlocksOf` の年の塊）。本番と検査用の保存の両方が使う
 */
export const keepsGameBlock = (name, prepared) =>
  isGameBlockName(name) && (prepared?.keepBlocksOf || []).some((key) => isBlockOfYear(name, key));
/**
 * 今季の試合結果（`season.results[].result`）が、日程の同じ試合（`season.schedule[].result`）と
 * 同じ中身のときに置く印。
 * ⚠ 試合を進めた直後は**同じオブジェクト**を両方に入れている（`daySimulation.js`）のに、
 *    保存では2回書いていた（1年目8月の芯で約1.8MB。監査 2026-11-20、いしだ「おすすめで」）。
 *    読むときは日程の方のオブジェクトを指し直す（試合直後と同じ形に戻る）。
 * ⚠ 中身が1文字でも違えば印にしない（そのまま書く）。どちらかをその場で書き換えるところは無い
 *    （書き換えるときは `slimStoredResults` のように新しいオブジェクトに差し替える）。
 */
export const SAME_AS_SCHEDULE = '@schedule';

/**
 * 日程の試合 id → 結果。**結果のある試合だけ**入れる（印にするときと戻すときで同じ引き方にする）。
 * ⚠ 2026-11-20 監査。以前は戻す側だけ結果の無い試合も入れていて、同じ id が日程に2つあると
 *    後に出た方（結果の無い方）を引き、印にしたときと別の試合を見ることがあった
 */
function resultsById(schedule) {
  const byId = new Map();
  for (const game of schedule || []) if (game?.result) byId.set(game.id, game.result);
  return byId;
}

/** 保存する芯: 今季の試合結果の二重持ちを印にした写し（元は変えない） */
function packResults(core) {
  const season = core?.league?.season;
  if (!Array.isArray(season?.results) || !Array.isArray(season?.schedule)) return core;
  const byId = resultsById(season.schedule);
  let changed = false;
  const results = season.results.map((entry) => {
    const twin = entry?.result && byId.get(entry.gameId);
    if (!twin || (twin !== entry.result && JSON.stringify(twin) !== JSON.stringify(entry.result)))
      return entry;
    changed = true;
    return { ...entry, result: SAME_AS_SCHEDULE };
  });
  if (!changed) return core;
  return { ...core, league: { ...core.league, season: { ...season, results } } };
}

/** 読んだ芯: 印を日程の同じ試合の結果に戻した写し（元は変えない） */
function unpackResults(core) {
  const season = core?.league?.season;
  if (!Array.isArray(season?.results) || !season.results.some((e) => e?.result === SAME_AS_SCHEDULE))
    return core;
  const byId = resultsById(season.schedule);
  const results = season.results.map((entry) => {
    if (entry?.result !== SAME_AS_SCHEDULE) return entry;
    const twin = byId.get(entry.gameId);
    if (!twin) throw new Error(`試合 ${entry.gameId} の結果が日程に見つかりません`);
    return { ...entry, result: twin };
  });
  return { ...core, league: { ...core.league, season: { ...season, results } } };
}
const WORLD_KEYS = ['pools', 'world', 'released'];
import {
  packRecords,
  unpackRecords,
  packPastGames,
  unpackPastGames,
  packGamesPart,
  unpackGamesPart,
} from './recordPacking.mjs';
import { seasonDigestFor, usableDigest } from '../seasonDigest.mjs';
import { attachSeasonDigest } from './seasonGuard.mjs';

/** 読まなかった今季の試合の番人に触れたときの理由の頭（`runWithLightRead` が塊まで読んでやり直す） */
const SEASON_GAMES_TOUCH = '今季の試合';
export class NeedsFullWorld extends Error {
  constructor(reason) {
    super(`軽い読み込みでは足りません（${reason}）`);
    this.name = 'NeedsFullWorld';
  }
}

/** 分けた形か（古い保存は bundle そのもの） */
export const isSplitSnapshot = (snapshot) =>
  READABLE_FORMATS.includes(snapshot?.snapshotFormat);

/**
 * 記録から、終わった年（`year` より前）の試合の記録を抜き出す。元の記録は変えない。
 * ⚠ 抜いた場所に印を置く（キーの順を変えないため。全体を読んだとき1文字も違わないこと）
 */
function splitPastGames(records, year, { keepPastGames = false } = {}) {
  if (!isObject(records?.seasons) || !Number.isFinite(year)) return { records };
  let pastGames = null;
  let seasons = null;
  for (const [key, season] of Object.entries(records.seasons)) {
    // ⚠ 印のまま来た（軽い読みの記録を全体の保存に回した）なら止める。黙って飛ばすと
    //    pastGames にその年が入らず、次に読むとき戻せなくてリーグが読めなくなる。
    //    `keepPastGames`（世界まで読んだ。終わった年の試合は前の部分をそのまま使う）なら印のままでよい
    if (season?.games === PAST_GAMES) {
      if (keepPastGames) continue;
      throw new Error(`終わった年（${key}）の試合の記録が印のまま保存されようとしました`);
    }
    if (!(Number(key) < year) || !isObject(season?.games)) continue;
    // ⚠ 前の部分を使い回すときに、印でない終わった年が混じったら止める（その年だけの部分になり、
    //    ほかの年が消える）。年が変わったら全体で読み直している（`assembleWorld` の `inspect`）
    if (keepPastGames)
      throw new Error(`終わった年（${key}）の試合の記録を、前の部分を使い回したまま保存しようとしました`);
    pastGames ||= {};
    seasons ||= { ...records.seasons };
    pastGames[key] = season.games;
    seasons[key] = { ...season, games: PAST_GAMES };
  }
  return pastGames ? { records: { ...records, seasons }, pastGames } : { records };
}

/** 印の場所に、終わった年の試合の記録を戻す（その場で書き換える） */
function restorePastGames(records, pastGames, guardOf = null) {
  for (const [key, season] of Object.entries(records?.seasons || {}))
    if (season?.games === PAST_GAMES) {
      // 終わった年の試合を読まなかった（`assembleWorld`）なら、印の場所を番人にする
      if (guardOf) {
        season.games = guardOf(key);
        continue;
      }
      if (!isObject(pastGames?.[key])) throw new Error(`終わった年（${key}）の試合の記録が見つかりません`);
      season.games = pastGames[key];
    }
  return records;
}

/**
 * 全体の bundle を芯と部分に分ける。返す core は保存用の包み（部分の参照は呼ぶ側が入れる）。
 * 元の bundle は変えない。
 */
export function splitBundle(bundle, { keepPastGames = false } = {}) {
  const order = { bundle: Object.keys(bundle) };
  const { backup, ...rest } = bundle;
  const parts = {};
  // ⚠ 部分に出すのは**オブジェクト（配列を含む）だけ**。null や文字列を番人に差し替えると、
  //    `if (bundle.backup)` のような真偽の判定が、番人に触れないまま逆の答えになる
  if (isObject(backup)) parts.backup = backup;
  else if (backup !== undefined) rest.backup = backup;
  const league = rest.league;
  const names = league?.season?.settings?.teamNames;
  if (!league?.game?.teams || !Array.isArray(names))
    return { core: packResults(rest), order, parts };
  order.league = Object.keys(league);
  order.game = Object.keys(league.game);
  const inLeague = new Set(names);
  const coreTeams = {};
  const otherTeams = {};
  for (const [name, team] of Object.entries(league.game.teams))
    (inLeague.has(name) ? coreTeams : otherTeams)[name] = team;
  // 球団の並び（全体）。軽い読みで「リーグ外の球団名」を見分けるのにも使う
  order.teams = Object.keys(league.game.teams);
  const game = { ...league.game, teams: coreTeams };
  const world = { teams: otherTeams };
  // 番人の形（配列か）。`Array.isArray` は番人を通らずに中身の形を答えるので、元と揃える
  order.arrays = [];
  for (const key of WORLD_KEYS)
    if (Object.hasOwn(game, key) && isObject(game[key])) {
      world[key] = game[key];
      if (Array.isArray(game[key])) order.arrays.push(key);
      delete game[key];
    }
  if (Array.isArray(backup)) order.arrays.push('backup');
  parts.world = world;
  const { records, ...leagueRest } = league;
  if (records !== undefined) {
    const split = splitPastGames(records, league.season?.year, { keepPastGames });
    // 今季の試合は塊に分け、数の行は詰めて保存する（`recordPacking.mjs`。読むときに戻す）
    const season = splitSeasonGamesWithDigest(split.records, league);
    parts.records = packRecords(season.records);
    for (const [name, games] of Object.entries(season.blocks)) parts[name] = packGamesPart(games);
    if (split.pastGames) parts.pastGames = packPastGames(split.pastGames);
  }
  return { core: packResults({ ...rest, league: { ...leagueRest, game } }), order, parts };
}

const isObject = (value) => value !== null && typeof value === 'object';

const ordered = (keys, source) => {
  const out = {};
  for (const key of keys || []) if (Object.hasOwn(source, key)) out[key] = source[key];
  for (const key of Object.keys(source)) if (!Object.hasOwn(out, key)) out[key] = source[key];
  return out;
};

/** 芯と全部の部分から、分ける前の bundle に戻す */
export function assembleBundle(core, order, parts, { pastGuardOf = null } = {}) {
  const bundle = { ...unpackResults(core) };
  if (parts.backup !== undefined) bundle.backup = parts.backup;
  const league = bundle.league;
  if (league && order?.teams) {
    const world = parts.world || { teams: {} };
    const teams = {};
    for (const name of order.teams) {
      if (Object.hasOwn(league.game.teams, name)) teams[name] = league.game.teams[name];
      else if (Object.hasOwn(world.teams, name)) teams[name] = world.teams[name];
    }
    for (const [name, team] of Object.entries(league.game.teams))
      if (!Object.hasOwn(teams, name)) teams[name] = team;
    const game = { ...league.game, teams };
    for (const key of WORLD_KEYS)
      if (Object.hasOwn(world, key)) game[key] = world[key];
    const nextLeague = { ...league, game: ordered(order.game, game) };
    if (parts.records !== undefined)
      nextLeague.records = restorePastGames(
        restoreSeasonGames(unpackRecords(parts.records), parts),
        unpackPastGames(parts.pastGames),
        pastGuardOf,
      );
    bundle.league = ordered(order.league, nextLeague);
  }
  return ordered(order?.bundle, bundle);
}

/**
 * 命令を「まず軽い読み、だめなら全体で読み直して」走らせる。
 * ⚠ **本番（`SupabaseStore.transaction`）と検査用の保存（`MemoryStore.transaction`）で
 *    同じこの判定を使う**。両方に書き写していると、片方だけ直したときに検査が本番の
 *    取りこぼしを捕まえられなくなる。
 *
 * - `load(light, mode)` … 保存を読む。軽い読み（`mode` が 'light'・'light-games'）なら `run` に `assembleLight` の
 *   （'light' は今季の試合の塊を読まない。'light-games' は読む）、
 *   'world' なら `assembleWorld` の返り値を入れて返す。'all' は全部（`run` なし）
 * - `attempt(loaded)` … 命令を走らせ、`{ outcome, prepared, ... }` を返す。
 *   `prepared` は変更を保存する形（軽い読みなら `run.inspect(bundle)`。null は保存できない）
 *
 * 全体で読み直すのは、軽い読みで: 番人（世界・記録）に触れた（命令が例外を握りつぶしても
 * 印は残る）・複製で落ちた（`DataCloneError`。番人は複製できない）・変更があるのに
 * 軽い読みのまま保存できない（リーグや世界を差し替えた）とき。
 * 返り値は `attempt` の返り値に、読んだもの（`loaded`）と読んだ回数（`attempts`）を足したもの。
 */
export async function runWithLightRead({ full = false, load, attempt, onEscalate = () => {} }) {
  // 読み方: 'light'（芯と記録）→ 'world'（終わった年の試合のほか全部）→ 'all'（全部）。
  // ⚠ `full: true` は 'world' から始める。世界を読む命令（定期進行・提出・トレードなど）も
  //    終わった年の試合はまず読まない。その記録は1年で約22MB（展開後）ずつ増え、全部を読むと
  //    読み・複製・書き出し（変わっていないかの確かめに JSON にする）が年々重くなっていた
  //    （3年目で1回あたり約1.5秒、10年目で約6秒の見込み）。触ったら 'all' で読み直す
  // ⚠ 'light' は今季の試合の塊も読まない（番人と、保存の時に作った要約。監査23 判断2）。
  //    今季の試合にだけ触れた（要約の無い古い保存・要約で答えられない問い）なら、塊まで読む
  //    'light-games' でやり直す（世界はまだ読まない）。ほかに触れた・複製で落ちた（軽い読みには
  //    世界の番人がいつもあるので、塊を読んでも複製できない）なら 'all'
  let mode = full === 'all' ? 'all' : full ? 'world' : 'light';
  const next = (touched) =>
    mode === 'light' && typeof touched === 'string' && touched.startsWith(SEASON_GAMES_TOUCH) ? 'light-games' : 'all';
  for (let attempts = 1; ; attempts++) {
    const loaded = await load(mode.startsWith('light'), mode);
    const run = loaded.run || null;
    let result;
    try {
      result = await attempt(loaded);
    } catch (error) {
      if (run && (run.tracker.touched || error?.name === 'DataCloneError')) {
        onEscalate(run.tracker.touched, error);
        mode = next(run.tracker.touched);
        continue;
      }
      throw error;
    }
    if (run && (run.tracker.touched || (!result.outcome?.unchanged && !result.prepared))) {
      onEscalate(run.tracker.touched, null);
      mode = next(run.tracker.touched);
      continue;
    }
    return { ...result, loaded, attempts, mode };
  }
}

/** 触ったら印を付けて止まる番人を作る道具（`assembleLight`・`assembleWorld`） */
function guardKit() {
  const tracker = { touched: null };
  const touch = (reason) => {
    tracker.touched ??= reason;
    throw new NeedsFullWorld(reason);
  };
  const guard = (label, isArray = false) =>
    new Proxy(isArray ? [] : {}, {
      get: () => touch(label),
      set: () => touch(label),
      has: () => touch(label),
      ownKeys: () => touch(label),
      deleteProperty: () => touch(label),
      defineProperty: () => touch(label),
      getOwnPropertyDescriptor: () => touch(label),
      getPrototypeOf: () => touch(label),
    });
  return { tracker, touch, guard };
}

/**
 * 世界まで読む: 終わった年の試合（pastGames）**だけ**読まずに番人にし、ほかは全部読んで bundle を作る。
 * 返す `inspect(bundle)` は、命令のあと保存する形（`{ bundle, keepPastGames }`）を返す。
 * 終わった年の試合は前の部分をそのまま使うので、番人がその場所に残っていること・年が変わって
 * いないこと（今季が終わった年に入ると、その年を pastGames に書き足すことになる）が条件。
 * だめなら null（全体で読み直す）。
 * ⚠ 命令は番人を複製できない（`structuredClone` は `DataCloneError`。全体で読み直しになる）。
 *    定期進行はリーグの写しを、終わった年の試合だけ同じものを指して作る（`leagueService` の `cloneLeague`）
 */
export function assembleWorld(core, order, parts) {
  const { tracker, guard } = guardKit();
  const pastGuards = {};
  const bundle = assembleBundle(core, order, parts, {
    pastGuardOf: (key) => (pastGuards[key] = guard(`終わった年の試合 ${key}`)),
  });
  const originalYear = bundle.league?.season?.year;
  const inspect = (after) => {
    if (tracker.touched) return null;
    const years = Object.keys(pastGuards);
    if (!years.length) return { bundle: after };
    const league = after.league;
    if (!league || league.season?.year !== originalYear || !isObject(league.records?.seasons)) return null;
    const seasons = { ...league.records.seasons };
    for (const key of years) {
      const season = seasons[key];
      if (!season || season.games !== pastGuards[key]) return null;
      seasons[key] = { ...season, games: PAST_GAMES };
    }
    return {
      bundle: { ...after, league: { ...league, records: { ...league.records, seasons } } },
      keepPastGames: true,
    };
  };
  return { bundle, tracker, inspect };
}

/**
 * 軽い読み: 芯と records だけで bundle を作り、world・backup は番人に差し替える。
 * `parts` に records が無く `refs` にはあるとき（読むだけの処理）は、records も番人にする。
 * 返す `inspect(bundle)` は、命令のあとで「軽い読みのまま保存できるか」と、保存する芯を返す。
 */
export function assembleLight(core, order, parts, refs) {
  const kit = guardKit();
  const { tracker, touch } = kit;
  const guard = (label) => kit.guard(label, order?.arrays?.includes(label));
  const bundle = { ...unpackResults(core) };
  const guards = {};
  // 終わった年の試合の記録の番人（年 → 番人）
  const pastGuards = {};
  // 読まなかった今季の試合の番人（年 → { guard, digest }）
  const seasonGuards = {};
  if (refs.backup) bundle.backup = guards.backup = guard('backup');
  const league = bundle.league;
  let teamsTarget = null;
  let teamsProxy = null;
  if (league && order?.teams) {
    teamsTarget = league.game.teams;
    const others = new Set(order.teams.filter((n) => !Object.hasOwn(teamsTarget, n)));
    const own = (key) => typeof key === 'symbol' || Object.hasOwn(teamsTarget, key);
    teamsProxy = new Proxy(teamsTarget, {
      get: (t, key, receiver) =>
        own(key) || !others.has(key) ? Reflect.get(t, key, receiver) : touch(`リーグ外の球団 ${key}`),
      has: (t, key) => (own(key) ? Reflect.has(t, key) : others.has(key) ? touch(`リーグ外の球団 ${key}`) : false),
      ownKeys: () => touch('球団の一覧'),
      getOwnPropertyDescriptor: (t, key) =>
        own(key) ? Reflect.getOwnPropertyDescriptor(t, key) : others.has(key) ? touch(`リーグ外の球団 ${key}`) : undefined,
      set: (t, key, value, receiver) => (own(key) ? Reflect.set(t, key, value, receiver) : touch(`球団の追加 ${String(key)}`)),
      defineProperty: (t, key, desc) => (own(key) ? Reflect.defineProperty(t, key, desc) : touch(`球団の追加 ${String(key)}`)),
      deleteProperty: (t, key) => touch(`球団の削除 ${String(key)}`),
    });
    const game = { ...league.game, teams: teamsProxy };
    for (const key of WORLD_KEYS)
      if (order.game?.includes(key) && !Object.hasOwn(game, key)) game[key] = guards[key] = guard(key);
    const nextLeague = { ...league, game: ordered(order.game, game) };
    if (parts.records !== undefined) {
      // ⚠ 終わった年の試合の記録は読まない。印の場所を番人にする（触ったら全体を読み直す）
      // ⚠ 今季の試合の塊も読まなかった（`parts` に無い）なら、その場所を番人にし、保存の時に作った要約を
      //    結び付ける（`seasonGuard.mjs`。ビュー・球団の索引は要約で答える）。触ったら塊まで読み直す
      nextLeague.records = restoreSeasonGames(unpackRecords(parts.records), parts, (key, digest) => {
        const g = (seasonGuards[key] = { guard: guard(`${SEASON_GAMES_TOUCH} ${key}`), digest });
        // ⚠ 使う側へは写しを渡す（ビューに載った答えをどこかが書き換えても、保存し直す要約は変わらない）
        if (usableDigest(digest)) attachSeasonDigest(g.guard, structuredClone(digest));
        return g.guard;
      });
      for (const [key, season] of Object.entries(nextLeague.records?.seasons || {}))
        if (season?.games === PAST_GAMES) season.games = pastGuards[key] = guard(`終わった年の試合 ${key}`);
    }
    // 記録も読まなかった（読むだけの処理。`SupabaseStore.readLight`）なら、記録も番人にする
    else if (refs.records) nextLeague.records = guard('records');
    bundle.league = ordered(order.league, nextLeague);
  }
  const shaped = ordered(order?.bundle, bundle);
  const original = { league: shaped.league, game: shaped.league?.game };
  const originalYear = shaped.league?.season?.year;
  /**
   * 保存する記録: 番人を印に戻した写し。番人を差し替えていた（終わった年の試合を書き換えた）なら null
   * ⚠ 番人のまま JSON にすると、番人に触れて落ちる
   */
  const withPastMarkers = (records) => {
    const years = Object.keys(pastGuards);
    const current = Object.keys(seasonGuards);
    if ((!years.length && !current.length) || !isObject(records?.seasons)) return records;
    const seasons = { ...records.seasons };
    for (const key of years) {
      const season = seasons[key];
      if (!season || season.games !== pastGuards[key]) return null;
      seasons[key] = { ...season, games: PAST_GAMES };
    }
    // 読まなかった今季の試合は印に戻し、要約もそのまま置く（試合は変わっていない。塊は前のまま）
    for (const key of current) {
      const season = seasons[key];
      if (!season || season.games !== seasonGuards[key].guard) return null;
      const { digest } = seasonGuards[key];
      seasons[key] = { ...season, games: SEASON_GAMES, ...(digest ? { gamesDigest: digest } : {}) };
    }
    return { ...records, seasons };
  };
  /**
   * 命令のあと: 番人に触っていない・形を差し替えていないなら、保存する芯と部分を返す。
   * 差し替えていた（リーグを作り直した・世界の部分を置き換えた）ら null（全体でやり直す）。
   */
  const inspect = (after) => {
    if (tracker.touched) return null;
    if (after.league !== original.league) return null;
    if (after.league && after.league.game !== original.game) return null;
    if (refs.backup && after.backup !== guards.backup) return null;
    // 退避が新しくオブジェクトとして入った（退避の命令）なら、全体で分け直す
    if (!refs.backup && isObject(after.backup)) return null;
    // 芯に置く形（番人と、部分から戻した記録を外す）。null などの値はそのまま芯に残す
    const coreOf = (source) => {
      const out = { ...source };
      if (refs.backup) delete out.backup;
      return out;
    };
    const nextOrder = { ...order, bundle: Object.keys(after) };
    if (after.league && !teamsProxy)
      // 分けていないリーグ（球団の一覧が無い形）は芯にまるごと入っている
      return { core: packResults(coreOf(after)), order: nextOrder, records: undefined, whole: true };
    if (!after.league) return { core: packResults(coreOf(after)), order: nextOrder, records: undefined };
    const game = after.league.game;
    if (game.teams !== teamsProxy) return null;
    for (const key of WORLD_KEYS) {
      if (guards[key] && game[key] !== guards[key]) return null;
      // 番人の無い（元は null などだった）所へオブジェクトが入ったら、全体で分け直す
      if (!guards[key] && isObject(game[key])) return null;
    }
    // リーグの球団の入れ替え（昇降格など）は全体で分け直す
    const names = after.league.season?.settings?.teamNames;
    if (!Array.isArray(names) || names.length !== Object.keys(teamsTarget).length || names.some((n) => !Object.hasOwn(teamsTarget, n)))
      return null;
    const { records: liveRecords, ...leagueRest } = after.league;
    // 年が変わった（今季より前の年が増えた）なら、全体で分け直す
    if (after.league.season?.year !== originalYear) return null;
    const records = withPastMarkers(liveRecords);
    if (records === null) return null;
    const coreGame = { ...game, teams: teamsTarget };
    for (const key of Object.keys(guards)) delete coreGame[key];
    const coreOut = coreOf(after);
    coreOut.league = { ...leagueRest, game: coreGame };
    nextOrder.league = Object.keys(after.league);
    nextOrder.game = Object.keys(game);
    // 今季の試合は塊に分けて返す（保存側は中身の変わった塊だけ上げ直す）
    const season = splitSeasonGamesWithDigest(records, after.league);
    const gameBlocks = {};
    for (const [name, games] of Object.entries(season.blocks)) gameBlocks[name] = packGamesPart(games);
    return {
      core: packResults(coreOut),
      order: nextOrder,
      records: packRecords(season.records),
      gameBlocks,
      // 塊を読まなかった年（前の塊の参照をそのまま使う。`keepsGameBlock`）
      keepBlocksOf: Object.keys(seasonGuards),
    };
  };
  return { bundle: shaped, tracker, inspect };
}
