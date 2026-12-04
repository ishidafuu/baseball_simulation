// ============================================================
// ビューの「開いたときに取りに行く」部分（監査 2026-12-04 の B1）。
//
// 【なぜ】ビュー（画面を開いたとき・ボタンを押すたびに返す全体）が上限 460KB の85%まで来ていた。
//   いちばん大きいのは、リーグの始まりの初期メンバー選択の20セット×24人（約350KB＝9割）と、
//   シーズン中の通算成績ランキング（`careerLeaders`。上位50人×12項目で約95KB＝3割）・
//   能力ランキング（`abilityLeaders`。上位10人×18項目で約55KB）。どれもその画面を開いたときにしか使わない。
//
// 【どうするか】端末が `lite=1` を付けて読んだら（`view` と `command` の返事）、この部分を外して返す
//   （`liteView`）。画面はその画面を開いたときに `?action=viewPart&part=<名前>` で取りに行く。
//   中身は同じビュー（サーバーが保存のたびに作った、その人のビュー）の同じ項目なので、並び・数は変わらない。
//
// ⚠ `lite` を付けない端末（更新していないアプリ）には今までどおり全部返す。
//    アプリは配った後に更新されないことがあるので、外すのは「付けてきた端末だけ」にする。
// ⚠ 外す部分を足すときは、その項目を読む画面（Web・アプリ）が全部取りに行く形になっているかを確かめる
//    （名前を grep する。紙面のように**ホームで使う**ものは外さない。外しても開いたらすぐ取りに行くので軽くならない）。
// ⚠ 能力ランキングは紙面も使う（全国紙の「プロ注目」`src/online/paper/national.js`・アプリの `FrontPageNational.kt`、
//    アプリの紙面の名前の印 `PaperNames.kt`）。なので軽いビューにも**行の名前・球団・年齢・値は全部残し**、
//    選手の小窓に出す能力だけを外す（`paperAbilityDigest`）。紙面は同じものになる。
// ============================================================

/**
 * 軽いビューで外して、開いたときに取りに行く部分。名前 → ビューの中の場所。
 * - `careerLeaders`・`abilityLeaders`: 選手タブ（リーグ史）のランキング
 * - `packs`・`pendingPacks`: 初期メンバー選択の20セットの選手（`phase.packs[].players`・`pendingPack.packs[].players`）。
 *   リーグの始まり（と途中参加の人）のこの手続きの間だけ、ビューの9割（約350KB）を占めていた。
 *   軽いビューでは**セットの要約（名前・特色・人数・平均年齢・取った人）は残し、選手（`players`）だけ外す**
 */
const PARTS = {
  careerLeaders: { path: ['careerLeaders'], strip: (v) => { delete v.careerLeaders; } },
  abilityLeaders: {
    path: ['abilityLeaders'],
    strip: (v) => { v.abilityLeaders = paperAbilityDigest(v.abilityLeaders); },
  },
  packs: {
    path: ['phase', 'packs'],
    strip: (v) => { v.phase = { ...v.phase, packs: v.phase.packs.map(packWithoutPlayers) }; },
  },
  pendingPacks: {
    path: ['pendingPack', 'packs'],
    strip: (v) => { v.pendingPack = { ...v.pendingPack, packs: v.pendingPack.packs.map(packWithoutPlayers) }; },
  },
};
export const LAZY_VIEW_PARTS = Object.freeze(Object.keys(PARTS));
/**
 * 中身が手続きの間は変わらない部分（セットの選手。取った人 `takenBy` は要約の方に残るので、選手は変わらない）。
 * 画面は版が上がっても読み直さない（並んでいるセットが同じ間）。ランキングは試合が進むと変わるので入れない
 */
export const STABLE_VIEW_PARTS = Object.freeze(['packs', 'pendingPacks']);
const pick = (view, path) => path.reduce((at, key) => (at && typeof at === 'object' ? at[key] : undefined), view);
for (const part of Object.values(PARTS)) part.of = (view) => pick(view, part.path);

/** ビューの中の場所（保存先がビューから1項目だけ読むとき。`SupabaseStore.readViewPart`） */
export const viewPartPath = (name) => (isLazyPart(name) ? [...PARTS[name].path] : null);

// ⚠ 外すのは選手の配列だけ。代わりに年齢の幅（`ages: [いちばん若い, いちばん上]`）を残す。セット一覧の説明
//    「年齢は19〜32歳です」（`PackSelect.jsx` の `packAgeRange`）を、選手を取りに行く前から正しく出すため
const packWithoutPlayers = (pack) => {
  if (!pack || typeof pack !== 'object' || !Array.isArray(pack.players)) return pack;
  const { players, ...rest } = pack;
  const ages = players.map((p) => p?.age).filter(Number.isFinite);
  return ages.length ? { ...rest, ages: [Math.min(...ages), Math.max(...ages)] } : rest;
};

/**
 * 能力ランキングの、紙面が読むぶん（全部の項目・全部の行。行は選手の小窓に出す能力 `batting`・`physical`・
 * `fielding`・`pitching` を外す。約47KB→約20KB）。
 * 使うのは全国紙の「プロ注目」（`paper/national.js`。ドラフトの気配の無いビューのときだけ）と、アプリの紙面の
 * 名前の印（`PaperNames.kt`。全部の行の名前・球団・id から、同じ名前の人がいれば印を付けない）。
 * ⚠ 行を減らさないこと。名前の印は「同じ名前の別人がいるか」を全部の行で見ている（減らすと別人に印が付く）
 * ⚠ 能力ランキングの画面はこれを使わないこと（小窓の能力が無い）。`lazyParts` に名前があれば取りに行く
 */
export function paperAbilityDigest(fields) {
  if (!Array.isArray(fields)) return fields;
  return fields.map((f) =>
    f && Array.isArray(f.rows)
      ? {
          ...f,
          rows: f.rows.map((r) => {
            if (!r || typeof r !== 'object') return r;
            const { batting: _b, physical: _p, fielding: _f, pitching: _q, ...rest } = r;
            return rest;
          }),
        }
      : f,
  );
}

/** ビューの中のその部分（無ければ undefined） */
export const viewPartOf = (view, name) => (isLazyPart(name) && view ? PARTS[name].of(view) : undefined);

/** 軽いビュー。外した部分の名前を `lazyParts` に載せる（載っていない古いサーバーなら、画面はビューの中を読む） */
export function liteView(view) {
  if (!view || typeof view !== 'object' || Array.isArray(view)) return view;
  const present = LAZY_VIEW_PARTS.filter((name) => Array.isArray(PARTS[name].of(view)));
  if (!present.length) return view;
  const out = { ...view };
  for (const name of present) PARTS[name].strip(out);
  out.lazyParts = present;
  return out;
}

/** 返事（`view` そのもの、または命令の返事 `{ ok, view }`）を軽くする */
export function liteReply(action, value) {
  if (action === 'view') return liteView(value);
  if (action === 'command' && value?.view) return { ...value, view: liteView(value.view) };
  return value;
}

/** 取りに行ける部分の名前か */
export const isLazyPart = (name) => typeof name === 'string' && Object.hasOwn(PARTS, name);
