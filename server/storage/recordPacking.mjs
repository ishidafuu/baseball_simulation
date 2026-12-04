// ============================================================
// 記録（records）と終わった年の試合（pastGames）の部分を、保存するときだけ詰めた形にする。
//
// 【なぜ】記録の大半は、試合ごと・選手ごとの数の行（打撃・投球の成績の行）だった。
//   1年目の終盤（702試合）で記録 22MB のうち、試合の箱の選手の行が約16MB。行はどれも
//   `{"games":1,"atBats":4,"hits":0,"doubles":0,…}` のように同じ鍵名を毎回書き、ほとんどが0。
//   記録は軽い読みでも毎回読み・書き（変わったかを確かめるのに文字にしてハッシュ）・圧縮する
//   ので、保存の時間はほぼこの大きさで決まっていた（監査 2026-12-04 B3）。
//
// 【形】数だけが並ぶ行（鍵の値がすべて有限の数）を `[形の番号, 値…]` にする。値がすべて0なら
//   `[形の番号]` だけ。形（鍵の並び）は部分ごとの表 `@lineShapes` に1回だけ書く。
//   → 鍵を後から足しても（完投・完封のように）、行ごとに自分の形を持つので読み違えない。
//   詰めるのは決まった場所の行だけ（`LINE_SITES`）。ほかはそのまま。
//
// ⚠ 元に戻せる形にすること。詰めて戻すと JSON で1文字も違わない（鍵の順も含む）。
//    数でない値（null・文字・入れ子）が1つでもある行は詰めない。行の場所に元から配列が
//    あった（ふつうは無い）ときは `{ "@array": 元の配列 }` に包み、戻すときにほどく
//    （包みと同じ形のオブジェクトも同じように包む）。
// ⚠ 詰めるときは元を変えない（生きたリーグの記録を指したまま保存するため）。
//    戻すときは読んだばかりの部分なので、その場で書き換える（写しを作る時間を省く）。
// ============================================================

const SHAPES = '@lineShapes';
const ARRAY = '@array';

const isObject = (value) => value !== null && typeof value === 'object';
const isPlain = (value) => isObject(value) && !Array.isArray(value);

/** 詰めた部分か（`{ "@lineShapes": [...], value }`） */
export const isPackedPart = (part) => isPlain(part) && Array.isArray(part[SHAPES]);

function packer() {
  const shapes = [];
  const index = new Map();
  /** 数の行を詰める。詰められない行はそのまま（元から配列なら包む） */
  const line = (value) => {
    if (Array.isArray(value)) return { [ARRAY]: value };
    if (!isPlain(value)) return value;
    // 包みと同じ形の行（`{ "@array": … }`）も包む（戻すときに中身を取り出すと元どおり）
    if (Object.hasOwn(value, ARRAY) && Object.keys(value).length === 1) return { [ARRAY]: value };
    const keys = Object.keys(value);
    const values = new Array(keys.length);
    let zero = true;
    for (let i = 0; i < keys.length; i++) {
      const v = value[keys[i]];
      if (typeof v !== 'number' || !Number.isFinite(v)) return value;
      values[i] = v;
      if (v !== 0) zero = false;
    }
    const signature = keys.join('\u0000');
    let id = index.get(signature);
    if (id === undefined) {
      id = shapes.length;
      shapes.push(keys);
      index.set(signature, id);
    }
    return zero ? [id] : [id, ...values];
  };
  return { shapes, line };
}

function unpacker(shapes) {
  const line = (value) => {
    if (Array.isArray(value)) {
      const keys = shapes[value[0]];
      if (!Array.isArray(keys)) throw new Error(`記録の行の形 ${value[0]} が見つかりません`);
      const out = {};
      const zero = value.length === 1;
      if (!zero && value.length !== keys.length + 1)
        throw new Error(`記録の行の数が形と合いません（形 ${value[0]}）`);
      for (let i = 0; i < keys.length; i++) out[keys[i]] = zero ? 0 : value[i + 1];
      return out;
    }
    if (isPlain(value) && Object.hasOwn(value, ARRAY) && Object.keys(value).length === 1) return value[ARRAY];
    return value;
  };
  return { line };
}

/** オブジェクトの値ごとに `fn` をかけた写し（鍵の順はそのまま） */
function mapValues(source, fn) {
  const out = {};
  for (const key of Object.keys(source)) out[key] = fn(source[key]);
  return out;
}

// ---- 詰める場所 ----
// 試合の箱の選手の行: games[id].teams[球団][i].batting / .pitching
// 選手の記録: players[key].stats.batting / .pitching、splits.batting[*] / .pitching[*]

function packGames(games, line) {
  if (!isPlain(games)) return games;
  return mapValues(games, (box) => {
    if (!isPlain(box) || !isPlain(box.teams)) return box;
    const teams = mapValues(box.teams, (rows) =>
      Array.isArray(rows)
        ? rows.map((row) => {
            if (!isPlain(row)) return row;
            const out = { ...row };
            if (Object.hasOwn(row, 'batting')) out.batting = line(row.batting);
            if (Object.hasOwn(row, 'pitching')) out.pitching = line(row.pitching);
            return out;
          })
        : rows,
    );
    return { ...box, teams };
  });
}
function unpackGames(games, line) {
  if (!isPlain(games)) return games;
  for (const box of Object.values(games)) {
    if (!isPlain(box) || !isPlain(box.teams)) continue;
    for (const rows of Object.values(box.teams)) {
      if (!Array.isArray(rows)) continue;
      for (const row of rows) {
        if (!isPlain(row)) continue;
        if (Object.hasOwn(row, 'batting')) row.batting = line(row.batting);
        if (Object.hasOwn(row, 'pitching')) row.pitching = line(row.pitching);
      }
    }
  }
  return games;
}
function packPlayers(players, line) {
  if (!isPlain(players)) return players;
  return mapValues(players, (p) => {
    if (!isPlain(p)) return p;
    const out = { ...p };
    if (isPlain(p.stats)) {
      out.stats = { ...p.stats };
      if (Object.hasOwn(p.stats, 'batting')) out.stats.batting = line(p.stats.batting);
      if (Object.hasOwn(p.stats, 'pitching')) out.stats.pitching = line(p.stats.pitching);
    }
    if (isPlain(p.splits)) {
      out.splits = { ...p.splits };
      for (const side of ['batting', 'pitching'])
        if (isPlain(p.splits[side])) out.splits[side] = mapValues(p.splits[side], line);
    }
    return out;
  });
}
function unpackPlayers(players, line) {
  if (!isPlain(players)) return players;
  for (const p of Object.values(players)) {
    if (!isPlain(p)) continue;
    if (isPlain(p.stats)) {
      if (Object.hasOwn(p.stats, 'batting')) p.stats.batting = line(p.stats.batting);
      if (Object.hasOwn(p.stats, 'pitching')) p.stats.pitching = line(p.stats.pitching);
    }
    if (isPlain(p.splits))
      for (const side of ['batting', 'pitching']) {
        const lines = p.splits[side];
        if (isPlain(lines)) for (const key of Object.keys(lines)) lines[key] = line(lines[key]);
      }
  }
  return players;
}

/** 保存する記録の部分（元は変えない）。記録でない値はそのまま */
export function packRecords(records) {
  if (!isPlain(records) || !isPlain(records.seasons)) return records;
  const { shapes, line } = packer();
  const seasons = mapValues(records.seasons, (season) => {
    if (!isPlain(season)) return season;
    const out = { ...season };
    if (Object.hasOwn(season, 'games')) out.games = packGames(season.games, line);
    if (Object.hasOwn(season, 'players')) out.players = packPlayers(season.players, line);
    return out;
  });
  return { [SHAPES]: shapes, value: { ...records, seasons } };
}
/** 読んだ記録の部分を元の形に戻す（その場で書き換える）。詰めていない部分（形式4まで）はそのまま */
export function unpackRecords(part) {
  if (!isPackedPart(part)) return part;
  const { line } = unpacker(part[SHAPES]);
  const records = part.value;
  for (const season of Object.values(records?.seasons || {})) {
    if (!isPlain(season)) continue;
    if (Object.hasOwn(season, 'games')) unpackGames(season.games, line);
    if (Object.hasOwn(season, 'players')) unpackPlayers(season.players, line);
  }
  return records;
}
/** 保存する終わった年の試合の部分（年 → 試合）。元は変えない */
export function packPastGames(pastGames) {
  if (!isPlain(pastGames)) return pastGames;
  const { shapes, line } = packer();
  return { [SHAPES]: shapes, value: mapValues(pastGames, (games) => packGames(games, line)) };
}
/** 読んだ終わった年の試合の部分を元の形に戻す（その場で書き換える） */
export function unpackPastGames(part) {
  if (!isPackedPart(part)) return part;
  const { line } = unpacker(part[SHAPES]);
  for (const games of Object.values(part.value || {})) unpackGames(games, line);
  return part.value;
}

/** 保存する今季の試合の塊（試合 id → 箱）。元は変えない */
export function packGamesPart(games) {
  const { shapes, line } = packer();
  return { [SHAPES]: shapes, value: packGames(games, line) };
}
/** 読んだ今季の試合の塊を元の形に戻す（その場で書き換える） */
export function unpackGamesPart(part) {
  if (!isPackedPart(part)) return part;
  const { line } = unpacker(part[SHAPES]);
  return unpackGames(part.value, line);
}
