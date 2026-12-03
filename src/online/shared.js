// ⚠ `pyramidLeague` は `shared` を読まないので、ここから読んでも循環しない
import { SEASON_TURNS } from './pyramidLeague.js';
// ⚠ **保存された世界の形を変えたら上げること**。上げないと、古い形のリーグが
//    `assertLeagueVersion` を素通りして読み込まれ、どこか遠くで落ちる。
//    上げれば「ゲームのバージョンが対応していません」で止まるので原因が分かる。
//    24 = 自由契約の選手（シーズン中の獲得）の申し込みと印・自主トレの印、
//    23 = 育成の的（選手の campAim）・時間軸の外れた年数（指導者の horizonMiss）、
//    22 = 球団のロゴと色（人が作ったもの）、
//    21 = 打撃フォーム（オープン/スクエア/クローズ）、
//    20 = 試合記録の打席の行に塁の走者と打球の向き・飛距離・角度（打席速報）、
//    19 = 救援の同じ役割の中の順番、
//    18 = 初期セットの選手に出身（高校・大学）、
//    17 = プロ指名の記録に指名した時点の能力、
//    16 = 試合記録に回ごとの攻撃（打席の順）、
//    15 = 上限を超えて保存された能力・疲労を上限へ丸めた（能力の上限は99）、
//    14 = 終わった年の、途中で球団を移った選手の球団ごとの成績・参加した年（joinedYear）、
//    （各段の中身は `leagueMigration.js` の `MIGRATIONS` の note が正本）
//    13 = 人どうしの関わり（お知らせ・取引の記録・最後に来た時刻・予告先発・練習試合・ひとこと）、
//    12 = 指導者にビジョン（攻めの型・守りの型・時間軸）・育成観・語り口を足した、
//    11 = キャンプのサブ練習に対象（球種・守備位置）を足した、
//    10 = 指導者（監督・投手コーチ・野手コーチ）と人の球団の任せ方、
//    9 = 年代記（節目・引退・裏の大会）と年度の記録の部分け・昇降格、
//    8 = 初期メンバーのセットを型ごとに変えた（途中参加の人は版を持つ）・キャンプの伸び、
//    7 = 45分1ターン・1週224ターン（120試合・3連戦）、
//    6 = 球団間のトレード、5 = 初期メンバー選択（4 = 検証モード、
//    3 = 招待コード廃止、2 = 2部制12球団・招待制・毎正時24ターン、
//    1 = 固定4球団・2人・1日7枠）。
// ⚠ 上げてもリーグは**作り直せない**（`create` は既存リーグがあると拒む）。
//    `docs/online/PRODUCTION_SETUP.md` の作り直し手順で制御行を空にすること。
export const ONLINE_SCHEMA = 24;
/**
 * 試合の計算方法の版（`online-N`）。
 * ⚠ 前は**上げると「リーグを作り直してください」で止まる**作りだったので、計算をこの1か月で何度も
 *    変えたのに一度も上げられなかった（2026-12-01 の負債の洗い出し）。いまは N が小さい保存は
 *    移行で `engineVersion` を書き換えるだけで読める（`leagueMigration.js`）。上げると、次の定期処理
 *    （5分以内）で移り、全員のビューが作り直される。N が大きい保存（新しいサーバーが書いたもの）は
 *    古いサーバーでは触らない。
 * ⚠ 上げるときは数を1つ上げる（`online-1` → `online-2`）。名前の形を変えると比べられない（`engineRank`）
 */
export const ONLINE_ENGINE_VERSION = 'online-1';
/** 計算の版の番号（`online-N` の N）。形が違えば NaN（比べられない＝移行しない） */
export const engineRank = (version) => {
  const m = /^online-(\d+)$/.exec(version ?? '');
  return m ? Number(m[1]) : NaN;
};

// ---- ターンの長さ
/**
 * 1ターンの実時間（分）。
 *
 * ⚠ **1日を割り切る数にすること**。`nextProgressionAt` は「その日の枠を順に見て、
 *    今より後の最初の枠へ」で次の時刻を決めるので、割り切れないと日付が変わる
 *    ところで枠の間隔が狂う。45分なら 1440/45 = 32枠でちょうど収まる。
 * ⚠ **1週間の枠数が、シーズンの作りと噛み合っていること**（下の表）。
 *      45分 × 32枠 = 24時間 → 1日32ターン・1週224ターン
 *      月〜金 160ターン = 120試合 + 休養40（`SEASON_TURNS` / `REST_EVERY`）
 *      土 32ターン = 契約更改とトライアウト、日 32ターン = キャンプ
 *    合計 224。**シーズン1つ＝実時間1週間**は毎正時の頃から変えていない。
 * ⚠ 以前は1時間（1日24枠・1週168ターン）で、月〜金の120ターンに
 *    100試合（5試合に1休）を詰めていた。休養が足りず、実測でレギュラーの
 *    疲労が終盤190（最大829）まで積み上がり、打率 .237→.189、
 *    本塁打率 0.58→0.28 とシーズン後半が別のゲームになっていた。
 */
export const TURN_MINUTES = 45;
export const TURNS_PER_DAY = (24 * 60) / TURN_MINUTES;

// 進行する時刻。⚠ **手で並べないこと**（45分刻みは :00 :45 :30 :15 と巡るので
//    書き写すと必ず間違える）。`TURN_MINUTES` から作る。
// ⚠ **夜間も止めない**。以前は1日7回・夜間休止だったが、多人数ペナントの
//    設計で全時間帯に変えた。
export const PROGRESSION_TIMES = Array.from({ length: TURNS_PER_DAY }, (_, i) => {
  const minutes = i * TURN_MINUTES;
  const h = String(Math.floor(minutes / 60)).padStart(2, '0');
  const m = String(minutes % 60).padStart(2, '0');
  return `${h}:${m}`;
});

export class OnlineError extends Error {
  constructor(message, status = 400, code = 'invalid') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function requireOnline(
  condition,
  message,
  status = 400,
  code = 'invalid',
) {
  if (!condition) throw new OnlineError(message, status, code);
}

/**
 * 球団の略称（＝地域名）。サーバー（`membership.js` の `teamDisplayOf`）と Web の小窓が
 * 同じものを使う（2か所に書かない）。
 * - `city`: 分けて付けた地域名。あればそのまま略称
 * - `shown`: 表示名。内部名（`name`）と違う＝分けずに付け替えた球団は頭3文字（「美瑛ブ」）
 * - `base`: 枠の既定の略称（都市）。付け替えていない球団はこれ
 */
export const shortNameOf = ({ city, shown, name, base }) =>
  city || (shown && shown !== name ? [...shown].slice(0, 3).join('') : base || name);

/**
 * 略称（＝地域名）がほかの球団とぶつかるか。ぶつかる相手（`entries` の1件）を返す。
 *
 * ⚠ いしだ 2026-11-20 判断1（おすすめで）: 略称は地域名そのものなので、同じリーグに
 *    「旭川」が2つあると順位表・日程・速報の狭い欄でどちらか分からない。
 * ⚠ **リーグを問わず全球団と比べる**（2026-11-20 監査で決まりを変えた）。初めは同じ
 *    リーグだけと比べていたが、昇降格（`applyPyramidMovements`）で球団は毎年リーグを
 *    移るので、2部で「札幌」を取った人が昇格すると1部に「札幌」が2つになっていた。
 *    12球団しかないので、全球団のいまの略称と比べる。
 * ⚠ **ほかの枠の既定の略称（`base`）も取っておく**。CPUに戻す（`releaseMember`）と
 *    枠は既定の名前に戻るので、「札幌」の枠を「函館」にした人の後で別の人が「札幌」を
 *    取ると、その人を外したときに「札幌」が2つになっていた。
 * ⚠ `entries` は `{ name, short, base, label }` の並び。サーバーは球団から
 *    （`teamDisplayOf`）、Web の小窓はビュー（`teamLabels`）から作る。判定はここ1か所に置く。
 * ⚠ **いまの略称のままなら断らない**。既にぶつかっている保存データ（移行しない）でも、
 *    名前を変えずにひとことだけ直す（古い送り方は毎回 `teamName` も送る）のは通す。
 */
export function findShortClash(entries, self, next) {
  const me = (entries || []).find((e) => e.name === self);
  if (!next || !me || next === me.short) return null;
  return (entries || []).find((e) => e.name !== self && (e.short === next || e.base === next)) || null;
}
/** 断るときの文（サーバーと小窓で同じ） */
export const shortClashMessage = (next, clash) =>
  clash.short === next
    ? `略称「${next}」は${clash.label}と同じです。別の地域名にしてください`
    : `略称「${next}」は${clash.label}の元の略称なので使えません。別の地域名にしてください`;
/**
 * いまのコードで読めるか（保存の形 `schema` と計算の版 `engineVersion` の両方）。
 * ⚠ 版の照合はここ1つ。命令の門番（`assertLeagueVersion`）と移行（`leagueMigration.js`）が使う
 */
export const isCurrent = (league, target = ONLINE_SCHEMA) =>
  league?.schema === target &&
  league?.engineVersion === ONLINE_ENGINE_VERSION;

export function assertLeagueVersion(league) {
  requireOnline(
    isCurrent(league),
    'ゲームのバージョンが対応していません。更新を確認してください',
    409,
    'version',
  );
}

// サーバー時刻を基準にする。日本時間に夏時間はない。
export function nextProgressionAt(now) {
  const ms = new Date(now).getTime();
  requireOnline(Number.isFinite(ms), '時刻が不正です');
  const jst = new Date(ms + 9 * 3600000);
  const midnight =
    Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth(), jst.getUTCDate()) -
    9 * 3600000;
  for (const time of PROGRESSION_TIMES) {
    const [h, m] = time.split(':').map(Number);
    const candidate = midnight + (h * 60 + m) * 60000;
    if (candidate > ms) return new Date(candidate).toISOString();
  }
  // 今日のぶんを使い切ったら、翌日の最初の枠へ。
  // ⚠ **先頭の枠から求めること**。以前は 8時 を直に書いており、
  //    `PROGRESSION_TIMES` を変えても追従しなかった。
  const [fh, fm] = PROGRESSION_TIMES[0].split(':').map(Number);
  return new Date(midnight + 86400000 + (fh * 60 + fm) * 60000).toISOString();
}

/**
 * ゲーム内の日付を**ターン**に直す。開幕（4/1）が第1ターン。
 *
 * ⚠ オンラインは**ターンで進む**（1ターン＝実時間45分＝ゲーム内1日）。
 *    ゲーム内の日付は進行の副産物でしかなく、画面に出すと
 *    「4/18って何試合目？」と数え直すことになる。画面はターンで出す。
 * ⚠ 休養日もターンに数える（160ターン中120試合）。「何試合目か」は
 *    球団ごとに違うので、試合の予定では別に数える（`ownUpcomingGames`）。
 * ⚠ 開幕前・シーズン後は範囲の外。`null` を返して、呼ぶ側で文面を変える。
 */
export const SEASON_START_MONTH = 4;
/**
 * 「その年のまとめ」（`yearSummary`）を出す時期か。年度更新（11/30）から**開幕した月の終わり**まで。
 * ⚠ キャンプが終わると日付は 4/1 へ飛ぶ（1〜3月は経過しない）ので、開幕前だけにすると
 *    実時間で約27時間（日曜のキャンプの間）しか見られず、日曜に開かなかった人は
 *    一度も見られなかった（監査 2026-11-20 Q1）。開幕した月（1ターン＝1日で約22時間）まで延ばす。
 * ⚠ サーバー（`server/yearSummary.mjs`。時期の外はビューに載せない）と画面で同じ関数を使う。
 */
export const isYearSummaryTime = (summaryYear, year, date) =>
  summaryYear != null &&
  summaryYear === year - 1 &&
  (date?.month || 0) <= SEASON_START_MONTH;
export function turnOfDate(date, turns = SEASON_TURNS) {
  if (!date?.year) return null;
  const start = Date.UTC(date.year, SEASON_START_MONTH - 1, 1);
  const at = Date.UTC(date.year, (date.month || 1) - 1, date.day || 1);
  const turn = Math.floor((at - start) / 86400000) + 1;
  return turn >= 1 && turn <= turns ? turn : null;
}

/**
 * 一覧に出すターンの表記（「第23ターン」）。範囲の外なら「開幕前」「シーズン終了」。
 * ⚠ 一覧では総数（/160）を繰り返さない。6試合ぶん並ぶと同じ数字が6回出る。
 */
export function turnLabel(date, turns = SEASON_TURNS) {
  const turn = turnOfDate(date, turns);
  if (turn) return `第${turn}ターン`;
  if (!date?.year) return '';
  return date.month < SEASON_START_MONTH ? '開幕前' : 'シーズン終了';
}

/** 見出しに出すターンの表記（「第23ターン / 160」）。総数はここだけ出す */
export function formatTurn(date, turns = SEASON_TURNS) {
  const turn = turnOfDate(date, turns);
  return turn ? `${turnLabel(date, turns)} / ${turns}` : turnLabel(date, turns);
}

/**
 * 登録できる守備位置（コンバートの選択肢）。
 * ⚠ DHは守備位置ではない（打順の枠）ので入れない。
 * ⚠ サーバーと画面の**両方がここを読む**。別々に並べると、画面に出ているのに
 *    サーバーが弾く位置ができる。
 */
export const CONVERT_POSITIONS = [
  'pitcher',
  'catcher',
  'first',
  'second',
  'third',
  'short',
  'left',
  'center',
  'right',
];

export const PHASE_LABELS = {
  pack_select: '初期メンバー選択',
  // ⚠ 初期編成はセット選択に置き換えた。移行の途中でしか現れないが、
  //    古い保存を読んだ瞬間に空欄にしないため名前だけ残す
  initial_tryout: '初期編成',
  camp: 'キャンプ',
  contract: '契約更改',
  tryout: 'トライアウト',
  offseason: '年度更新',
};

// ============================================================
// 1年の流れ（いまどの段階か）
//
// ⚠ いしだ指摘: シーズンが終わってから次が始まるまでの流れ・いまの段階・
//    何をすればいいかが分からない。左上は「シーズン終了」のままで、
//    手続きの合間は「決定待ちの手続きはありません」としか出ていなかった。
//    1年を7段階に並べ、**サーバーが段階を決めて**ビューに載せる（`stage`）。
//    画面（PC・スマホ・アプリ）はこの表で帯を描く。
// ⚠ アプリ（`mobile/.../Tables.kt` の `SEASON_STEPS`）と同じ文にすること。
// ⚠ 時刻の文は `PHASE_WINDOW_HOURS` と揃える（土曜の0〜12時・12〜21時）。
// ============================================================
export const SEASON_STEPS = [
  {
    key: 'season',
    label: 'シーズン',
    when: '月〜金',
    todo: '試合は自動で進みます。スタメン設定・投手起用を整えておきます。',
  },
  {
    key: 'postseason',
    label: 'プレーオフ',
    when: '土曜の未明',
    todo: '1部の上位でプレーオフを行い、今季の成績とタイトルを確定します（自動）。終わると契約更改が開きます。',
  },
  {
    key: 'contract',
    label: '契約更改',
    when: '土 0:00〜12:00',
    todo: '来季に残さない選手を選んで「この内容で決定」を押します。決めなければ標準案で進みます。',
  },
  {
    key: 'tryout',
    label: 'トライアウト',
    when: '土 12:00〜21:00',
    todo: '空いた枠に獲りたい選手の希望リストを作って決定します。決めなければ標準案で進みます。',
  },
  {
    key: 'year_end',
    label: '年度更新',
    when: '自動',
    todo: '加齢による伸び・衰え、引退、昇格・降格、新しい日程が入ります（決めることはありません）。順位・入退団・主なトピックは「その年のまとめ」で見られます。',
  },
  {
    key: 'camp',
    label: 'キャンプ',
    when: '日曜',
    todo: '育成方針と練習を決めて、4クールを1クールずつ実行します。終わらなかったぶんは締め切りで自動で行われます。',
  },
  {
    key: 'opening',
    label: '開幕',
    when: '月 0:00',
    todo: 'キャンプで伸びた能力を見て、スタメン設定・投手起用を整えて開幕を待ちます。',
  },
];

/**
 * いまの段階。`{ key, open }`。`open` が false なら**その段階の手前で待っている**
 * （例: 契約更改が済み、次の進行でトライアウトが開く）。
 *
 * ⚠ 手続きの合間を「何もない」にしないこと。契約更改→トライアウト、
 *    トライアウト→キャンプの間は次の進行（最大45分）まで手続きが無く、
 *    画面が止まって見えていた。
 * ⚠ 日付の境は `leagueEngine` の `openPhase` の呼び出し（11/9 契約更改・
 *    11/10 トライアウト・11/30 年度更新）と揃える。
 * @param {{ phaseKind?: string, regularLeft: boolean, regularPlayed: boolean, date: {month:number, day:number} }} s
 */
export function seasonStage({ phaseKind, regularLeft, regularPlayed, date }) {
  if (phaseKind === 'pack_select' || phaseKind === 'initial_tryout')
    return { key: 'pack_select', open: true };
  if (phaseKind === 'offseason') return { key: 'year_end', open: true };
  if (phaseKind) return { key: phaseKind, open: true };
  if (regularLeft)
    return regularPlayed
      ? { key: 'season', open: true }
      : { key: 'opening', open: false };
  const md = (date?.month || 0) * 100 + (date?.day || 0);
  if (md < 1109) return { key: 'postseason', open: true };
  if (md < 1110) return { key: 'tryout', open: false };
  return { key: 'year_end', open: false };
}

// ---- 日々の編成の決まり（サーバーの `server/dailyLineup.mjs` と、PC版の編成ページの両方が使う）
// ⚠ 画面はこの値で色を変え・説明を書く。サーバーと別に持つとずれるので、ここだけに置く。
/** 野手はこの疲労以上だと、その日だけ控えと入れ替えて休ませる */
export const FIELDER_REST_FATIGUE = 80;
/**
 * 休ませる目安ごとの疲労（自動采配の「疲れた野手を休ませる目安」`restLine`。`tactics.js`）。
 * 標準は `FIELDER_REST_FATIGUE`。疲労の打撃への響きは 疲労²/1200（60→-3・80→-5・100→-8）。
 * ⚠ アプリは gen-tables で同じ表（Tables.kt の REST_LINES）
 */
// ⚠ 2026-11-30 に20〜100の10刻みに広げた（いしだ「選手を休ませる目安をトグル型にして、自分で決められるように。
//    早めの疲労60でも遅い気がします」）。前からある3つの鍵（early・standard・late）はそのまま残す
//    （保存済みの編成とアプリの古い版が読めるように）。足した鍵は `rest20` のように疲労の数を付けた名前
export const REST_LINES = {
  rest20: 20,
  rest30: 30,
  rest40: 40,
  rest50: 50,
  early: 60,
  rest70: 70,
  standard: FIELDER_REST_FATIGUE,
  rest90: 90,
  late: 100,
};
/** その球団の休ませる目安の疲労（`team.onlineTactics`） */
export const restFatigueOf = (tactics) => REST_LINES[tactics?.restLine] ?? FIELDER_REST_FATIGUE;
/** 休ませる野手の代役に選べる守備適性の下限 */
export const SUBSTITUTE_MIN_FITNESS = 60;
/** 休ませる野手の代役に選べる控えの疲労（これ未満の控えだけが代役になる） */
export const SUBSTITUTE_FRESH_FATIGUE = 40;
/**
 * これを超えたら、**守備適性を問わず**その日は下げる。
 *
 * ⚠ 「守れる控えが居なければ休ませない」だけだと、その守備位置に代役の居ない
 *    レギュラーが**一度も休めないまま**シーズンを終える。実測で二塁手が疲労193
 *    （控えの二塁適性が最高53で、下限60に届かなかった）。疲労193の打者は
 *    1年打てないので、**1日の守備の穴より明らかに悪い**。
 * ⚠ 下限（`SUBSTITUTE_MIN_FITNESS`）は残す。ここは最後の逃げ道で、
 *    普段は適性のある控えが入る
 */
export const FIELDER_FORCE_REST_FATIGUE = 120;
/**
 * オンラインの野手が1試合（3打席以上）で溜める疲労（体力ごと）。
 *
 * ⚠ 先方指摘（2026-11-15）「休養日を増やしたことで疲労が溜まらなくなった。目安は体力80で全試合
 *    フル出場可能、体力50で10数試合で休息が必要、体力20で1試合ごとに休息が必要なくらい」。
 *    一人用の式（体力100→7・体力1→15）のままだと、3試合→休養日の巡で体力50でも約40試合、
 *    体力65以上は1年休まずに出られた。回復（`recoverAllPitcherFatigue` の野手の式）はそのままにし、
 *    溜まる量だけを体力50を境に折る: 50以上はゆるやかに減り（50→15・80→12）、50未満は急に増える（20→27）。
 *    回復力50で、体力80は休まず全試合・体力50は15試合目に初めて休み・体力20は出場4割
 *    （1試合出ては休む）になる。実測は `online-fatigue-check`。
 */
export const onlineFielderGameFatigue = (bodyStamina) => {
  const body = Number.isFinite(bodyStamina) ? bodyStamina : 50;
  return Math.round(body >= 50 ? 15 - (body - 50) * 0.1 : 15 + (50 - body) * 0.4);
};
/**
 * 1試合の出場で溜まる疲労（`withFielderGameFatigue` に渡す形）。**3打席以上**（四死球・犠打を含む）で溜まる。
 * ⚠ 一人用は「3打数以上」で数えていて、四球を2つ選んだ先発や9番打者（2打数で終わる日）は
 *    疲れないまま回復もしない日になっていた。実測でオンラインの先発の約2割がこれで抜けていた。
 */
export const onlineFielderFatigueFor = (bodyStamina, batting) => {
  const pa =
    (batting?.atBats || 0) +
    (batting?.walks || 0) +
    (batting?.hitByPitch || 0) +
    (batting?.sacrificeBunts || 0) +
    (batting?.sacrificeFlies || 0);
  return pa >= 3 ? onlineFielderGameFatigue(bodyStamina) : 0;
};
/**
 * オンラインの野手の1日の回復に掛ける倍率（休んだ日の回復。出た日は元から回復しない）。
 * ⚠ いしだ 2026-12-03「疲労は溜まれば溜まるほど回復もしにくくなる設定がいいかと」。
 *    `ONLINE_RECOVERY_SLOW_FROM`（80。休ませる目安の標準）までは1倍（今までどおり）、そこから
 *    `FIELDER_FORCE_REST_FATIGUE`（120）で `ONLINE_RECOVERY_FLOOR`（0.7）倍まで下がる（100で0.85倍）。
 *    目安を上げて（90・100・使わない）引っぱるほど、休ませても抜けにくくなる。
 * ⚠ 60から・120で0.5倍にした案は、全球団のシーズンで疲労が積み上がった（`online-engine-check`:
 *    平均 30.7→63.7・最大138、本塁打率 0.32→0.29）。休ませる目安（80）を越えた所から効かせると、
 *    平均 32.8→41.7・最大133（変える前は 30.7→30.7・最大104）
 * ⚠ 溜まる量（`onlineFielderGameFatigue`）は先方の目安（体力80で全試合・体力50で十数試合で休み）に
 *    合わせたものなので触らない。低い疲労では回復が変わらないので、その目安もほぼ動かない。
 *    投手（ローテの回り）と一人用は変えない。
 */
export const ONLINE_RECOVERY_SLOW_FROM = 80;
export const ONLINE_RECOVERY_FLOOR = 0.7;
export const onlineFielderRecoveryScale = (fatigue) => {
  if (!(fatigue > ONLINE_RECOVERY_SLOW_FROM)) return 1;
  const t = Math.min(1, (fatigue - ONLINE_RECOVERY_SLOW_FROM) / (FIELDER_FORCE_REST_FATIGUE - ONLINE_RECOVERY_SLOW_FROM));
  return 1 - (1 - ONLINE_RECOVERY_FLOOR) * t;
};
/** 先発はこの疲労以上だと、その日の登板を飛ばして次の先発が投げる */
export const STARTER_SKIP_FATIGUE = 40;

export function validateLineup(team, plan) {
  requireOnline(plan && typeof plan === 'object', '編成が不正です');
  requireOnline(
    Array.isArray(plan.battingOrder) && plan.battingOrder.length === 8,
    '野手8人の打順を指定してください',
  );
  requireOnline(
    plan.battingOrder.every((e) => e && typeof e === 'object'),
    '打順の指定が不正です',
  );
  const positions = [
    'catcher',
    'first',
    'second',
    'third',
    'short',
    'left',
    'center',
    'right',
  ];
  requireOnline(
    new Set(plan.battingOrder.map((e) => e.playerId)).size === 8,
    '同じ選手を重複して指定できません',
  );
  requireOnline(
    new Set(plan.battingOrder.map((e) => e.battingOrder)).size === 8 &&
      plan.battingOrder.every(
        (e) =>
          Number.isInteger(e.battingOrder) &&
          e.battingOrder >= 1 &&
          e.battingOrder <= 8,
      ),
    '打順は1〜8番を一度ずつ指定してください',
  );
  requireOnline(
    positions.every((pos) => plan.battingOrder.some((e) => e.position === pos)),
    '野手の守備位置を一度ずつ指定してください',
  );
  // ⚠ **投手もスタメンの野手に入れてよい**（二刀流。いしだ指摘: 投手でも野手で
  //    出られるように）。守備の上手い下手は適性が試合で効くだけ
  requireOnline(
    plan.battingOrder.every((e) =>
      team.players.some((p) => p.id === e.playerId && p.isActive !== false),
    ),
    '登録できない選手が含まれています',
  );
  requireOnline(
    Array.isArray(plan.starters) &&
      plan.starters.length > 0 &&
      plan.starters.length <= 8 &&
      new Set(plan.starters).size === plan.starters.length,
    '先発投手を1〜8人指定してください',
  );
  // ⚠ **野手も先発ローテに入れてよい**（二刀流）。投球の能力（`pitching`）は
  //    全員が持っている。先発と野手の兼任もよい: 先発の日だけ9番・投手に回り、
  //    空いた打順には控えが入る（`server/dailyLineup.mjs`）
  requireOnline(
    plan.starters.every((id) =>
      team.players.some(
        (p) => p.id === id && p.pitching && p.isActive !== false,
      ),
    ),
    '先発投手の指定が不正です',
  );
}

// JSONで往復する編集内容を比較する。オブジェクトのキー順は変更と扱わない。
export function sameEditState(a, b) {
  const canonical = (_key, value) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((key) => [key, value[key]]),
        )
      : value;
  return JSON.stringify(a, canonical) === JSON.stringify(b, canonical);
}

// ============================================================
// フェーズの締め切り
//
// ⚠ **1人が決めないと全員が止まる**のを避けるための仕組み。
//    非同期で遊ぶゲームなので、待ち続ける設計だと誰かの都合で週が進まない。
//    締め切りを過ぎたら未提出の人に既定案を当てて先へ進める。
//
// 曜日の割り当ては締め切りの置き方で決まる。シーズンは月曜0時に始まり、
// 160ターン（32×5日）で**金曜23時15分に終わる**。そこから、
//
//   土曜  ストーブリーグ（契約更改・トライアウト・オフシーズン）→ 締め切り 日曜0時
//   日曜  キャンプ・編成                                       → 締め切り 月曜0時
//   月曜  新シーズン開幕
//
// ⚠ 締め切りが曜日合わせを兼ねている。全員が早く決めても、次の開幕は
//    月曜0時まで来ない（曜日がずれない）。
// ============================================================

/**
 * キャンプで選べる練習。**サーバーと画面で同じ表を見る**。
 *
 * ⚠ 画面にだけメニューを増やさないこと。`TRAINING_MENUS` には
 *    「新球種習得（newpitch）」のようにオンラインのエンジンが動かさないものが
 *    あり、出すと選べるのに提出で弾かれる（実測で画面に出ていた）。
 */
export const CAMP_MENUS = [
  'batting',
  'baserunning',
  'fielding',
  'control',
  'velocity',
  'intensive_power',
  'intensive_meet',
  'intensive_speed',
  'intensive_control',
  'intensive_velocity',
  'intensive_defense',
  'intensive_eye',
];

/**
 * フェーズを行う曜日（JST。0=日曜 … 6=土曜）。締め切りはその翌日0時。
 *
 * ⚠ **初期編成にも締め切りを置くこと**。以前は「最初の1回くらいは全員を待とう」と
 *    締め切りを設けなかったが、1人が決めないだけでリーグが永久に止まった
 *    （実際、開幕前の日付のまま何日も動かなくなった）。
 *    **時間による進行が絶対**で、決めていない人は標準案で押し通す。
 * ⚠ 初期編成を土曜（＝締め切り日曜0時）に置くのは、その次のキャンプが
 *    月曜0時に締め切られて**月曜開幕**になるため。初期編成を日曜に置くと、
 *    キャンプの締め切りが1週間先になって開幕が遅れる。
 */

/**
 * 新球種習得で狙える球種。
 * ⚠ **表はここに書かない**。正本は `campTraining.js` の `PITCH_TYPES`（実際に
 *    覚えられる球種）で、ここはそれを別名で出すだけ。書き写すと、画面に
 *    出ているのに覚えられない球種ができる。
 */
export { PITCH_TYPES as CAMP_PITCH_TYPES } from '../season/campTraining.js';

/**
 * サブ練習で**対象を選べるもの**と、その対象の種類。
 *
 * ⚠ **選べるのに選ばせない、をやめる**。`executeSubTraining` は新球種の球種も
 *    サブポジの守備位置も `options` で受け取れるのに、オンラインは何も渡して
 *    いなかった。そのため新球種は中で抽選され、サブポジ練習は「対象の置き場が
 *    無い」という理由でメニューごと外れて、**野手のサブ練習が体づくり系だけ**に
 *    なっていた。
 * ⚠ 指定しても**成功率は上がらない**。新球種はフォーム適性と器用さで決まる。
 * ⚠ 「おまかせ」を残すこと（指定が無ければ従来どおり中で選ぶ）。
 * ⚠ フォーム改造（投手）と打席変更は**対象を選ばないと何もしない**（基礎体力になる）。
 *    一人用は選ばなければ中で抽選するが、オンラインは4クールを同じ指示で回すので、
 *    抽選だとクールごとにフォームが変わり続ける。変わったあと（対象＝いまの形）も基礎体力
 *    （`campSubKey`、サーバー）。先方回答（2026-11-16）「すぐやりたい」B3。
 */
export const CAMP_SUB_TARGETS = {
  // 覚えたい球種（まだ持っていないもの）
  newpitch: 'pitch',
  // 磨きたい球種（持っているもの）。分散させず1つに注ぐので伸びが速い
  breaking: 'ownPitch',
  // 覚えさせたい守備位置
  subposition: 'position',
  // 変えたいフォーム。⚠ **投手と野手で中身が違う**（`campTargetKind`）。
  //    投手は投球フォーム（`CAMP_FORMS`）、野手は打撃フォーム（`CAMP_STANCES`）
  form_change: 'form',
  // 変えたい打席（右・左・両）
  switch_hit: 'bats',
};

/** 対象を選ばないと練習しない種類（おまかせを出さない） */
export const CAMP_TARGET_REQUIRED = ['form', 'stance', 'bats'];
/** 打撃フォーム改造で選べるフォーム（いしだ 2026-11-23。中身は `BATTING_STANCES`） */
export const CAMP_STANCES = ['open', 'square', 'closed'];
/**
 * その選手にとっての「対象の種類」。
 * ⚠ フォーム改造だけ**投手と野手で別物**なので、menu の名前だけでは決まらない。
 *    サーバー（受け付け・実行）と画面（選択肢）が必ずこれを通すこと。
 */
export const campTargetKind = (key, player) =>
  key === 'form_change' && player?.position !== 'pitcher'
    ? 'stance'
    : CAMP_SUB_TARGETS[key];
/** フォーム改造で選べるフォーム */
export const CAMP_FORMS = ['overhand', 'threeQuarter', 'sidearm', 'submarine'];
/** 打席変更で選べる打席 */
export const CAMP_BATS = ['right', 'left', 'switch'];
/** いまの打席（`executeSubTraining` と同じ読み方） */
export const currentBats = (player) => player?.batting?.bats || player?.physical?.bats || 'right';

/**
 * キャンプのサブ練習。**サーバーと画面で同じ表を見る**。
 *
 * ⚠ 対象を選ぶものは `CAMP_SUB_TARGETS` に載せ、画面が対象の欄を出す。
 *    載せずに入れると、中で勝手に選ばれる。
 * ⚠ 変化球練習は対象を選べる（磨きたい持ち球。`CAMP_SUB_TARGETS` の ownPitch）。選ばなければ
 *    持っている変化球へ自動で振り分ける。
 */
export const CAMP_SUB_MENUS = [
  'physique',
  'weight',
  'stretch',
  // ⚠ 'defense_sub'（守備補強）はサブポジ練習にまとめた（2026-11-24）。古い名前は `canonicalSubMenu` で読み替える
  'long_throw',
  'eye',
  'clead_study',
  'breaking',
  'newpitch',
  'spin_analysis',
  // ⚠ **野手のサブ練習がこれ1つだけ欠けていた**（体づくり系しか選べなかった）
  'subposition',
  // ⚠ 対象を選ぶ（`CAMP_SUB_TARGETS`）。成功率は器用さで決まり、失敗すると制球・ミートが下がる
  'form_change',
  'switch_hit',
];

/**
 * 1球団が抱えられる選手の上限。
 * ⚠ **1か所に置くこと**。トライアウトの獲得人数・画面の上限・トレードの検査が
 *    別々に 24 と書いていると、変えたときに片方だけ残る。
 */
// ⚠ 26→28（先方要望 2026-11-16: 複数人のトレードができるように、最大28人まで抱えられる）。
//    自動で埋めるのは標準の26人まで（`ROSTER_STANDARD`）。27・28人目は、トライアウトで
//    獲得する人数を自分で決めたとき・トレードで増えたときだけ。CPU球団は26〜27人
//    （`autoRosterTarget`、server/leagueEngine.mjs）
export const ROSTER_LIMIT = 28;

/**
 * オンラインの目標構成（合計26人）。
 *
 * ⚠ **一人用の `ROSTER_TARGETS`（24人）とは別**。一人用の名簿と試合の釣り合いは
 *    24人で測ってあり、そこを動かすとドラフト・トライアウト・戦力外の
 *    釣り合いが全部ずれる。オンラインだけ枠を2つ増やすので、表を分けた。
 * ⚠ 合計は標準の人数（`ROSTER_STANDARD`）になる。上限（`ROSTER_LIMIT`）より小さくてよい
 *    （上限は複数人トレードのための余り。2026-11-16）。
 */
export const ONLINE_ROSTER_TARGETS = {
  pitcher: 11,
  catcher: 2,
  infielder: 6,
  outfielder: 7,
};

/**
 * 標準の人数（自動で埋める上限）。目標構成の合計（26人）。
 * ⚠ トライアウトで獲得する人数を決めていない案（標準案・指導者の案）と、画面の既定の人数はここまで。
 *    上限（`ROSTER_LIMIT`）まで自動で取ると、人の球団だけ28人になって控えの数で有利になる
 */
export const ROSTER_STANDARD = Object.values(ONLINE_ROSTER_TARGETS).reduce((a, b) => a + b, 0);

/** キャンプのクール数。一人用と同じ4回 */
export const CAMP_ROUNDS = 4;

/**
 * 版のずれ（`code: 'revision'`）だけなら、最新の版で1回だけ送り直す命令。
 *
 * ⚠ **PC・スマホ（`OnlineApp.jsx`）とアプリ（`OnlineApi.kt`、`gen-tables.mjs` で写す）が
 *    ここを読む**。別々に書いていたので、アプリだけ `campRound` が抜けて、45分ごとの進行や
 *    他の参加者の操作のあとにクールを実行すると「他の操作で更新されました」で止まっていた。
 * ⚠ 足してよいのは、版とは別に本当の食い違いを確かめている命令だけ。編成と提出は
 *    `baseLineup` / `baseSubmission`、キャンプはクール番号（同じクールは2回走らない）。
 *    トレードの申し込み・返事は足さない（送り直すと二重の申し込みになりうる）。
 */
export const RETRY_ON_REVISION = ['lineup', 'submit', 'campRound'];

/**
 * 育成方針ごとの「4クールでの伸びの目安」（1人あたりの平均。画面に出す）。
 *
 * ⚠ いしだ指摘: キャンプでどれくらい上がるのか、おまかせ（標準＝全体を伸ばす×技術）で
 *    いいのかが分からない。**実測の数字**を置く（`tools/sim-harness/camp-policy-probe.mjs`、
 *    初期セット26人×8回、2026-11-08。確率で丸める・まとめて1回丸める直しの後に測り直した 2026-11-14）。
 *    技術の3つは 2026-11-24 に測り直した（ミート・パワーを下げ・制球を上げ・守備補強をサブポジ練習にまとめた後。6回）。
 *    **全部を 2026-11-25 に測り直した**（集中練習の仕組みを「代償は伸びの割合・頭打ちでも伸びる」に
 *    変えた後。6回）。あわせて、それまで実測と食い違っていた体幹の数字も直した
 *    （`balanced:physique`・`patch:physique` は +8 と出していたが実測 +2、
 *     `sharpen:physique` は +8 と出していたが実測 +12。集中練習の変更とは別の、前からのずれ）。
 *    監査16（2026-11-25 夜）にもう一度測り直した（集中の倍率 2.4・帯を平らにした天井・球速と肩の連動の後。
 *    肩力は 0.5 未満になって消えた方針がある）。
 *    2026-11-29 に球速集中の直し（要望 #10）の後でもう一度測り直した。変わったのは
 *    `sharpen:physique` の体幹だけ（野手 +12→+10.5、投手 +12→+9.9）。
 *    2026-11-30 に制球の集中のゼロ点を 72 にした後（四球の減少の対策）でもう一度測り直した。変わったのは
 *    `sharpen:skill` の投手の制球だけ（+2→+0.9。いまの初期セットの制球は高い帯に多いので伸びにくい）。
 *    練習の式を変えたら測り直して書き直すこと。
 * ⚠ 体力・体幹は数字が大きく出るが、試合への効き方は打撃・制球より緩い
 *    （`ABILITY_HELP` の説明どおり）。合計の大きさで方針を選ばせないこと。
 */
export const CAMP_POLICY_GUIDE = {
  'balanced:skill': {
    fielder: '選球眼+2 ミート+2 パワー+1 回復+1',
    pitcher: 'スタミナ+5 制球+1 回復+1 肩力+1 球速+1',
  },
  'balanced:physique': {
    fielder: '体力+12 体幹+2 盗塁+2 バント+1',
    pitcher: '体力+12 スタミナ+10 体幹+2 球速+2',
  },
  'sharpen:skill': {
    fielder: 'ミート+2 選球眼+1 守備+1（いちばん高い能力に集中）',
    pitcher: '守備+2 制球+1',
  },
  'sharpen:physique': {
    fielder: '体幹+11 パワー+2 肩力+2 盗塁+2',
    pitcher: '体幹+10 肩力+2 球速+2 守備+2 スタミナ+1',
  },
  'patch:skill': {
    fielder: '守備+2 盗塁+1 選球眼+1 ミート+1・守備位置の適性（いちばん低い能力を底上げ）',
    pitcher: '守備+3 スタミナ+2',
  },
  'patch:physique': {
    fielder: '体力+12 盗塁+2 体幹+2 バント+1',
    pitcher: '体力+12 スタミナ+9 体幹+2 球速+1',
  },
};

/** 育成方針（やる気に効く）。`trainingPolicy` の `DIRECTIONS` / `PHASES` と揃える */
export const CAMP_DIRECTIONS = ['sharpen', 'balanced', 'patch'];
export const CAMP_PHASES = ['physique', 'skill'];

export const PHASE_WEEKDAY = {
  // ⚠ 初期メンバー選択も土曜扱い（締め切り日曜0時）。続くキャンプが
  //    月曜0時に締め切られて月曜開幕になる
  pack_select: 6,
  // ⚠ 3→4 の移行が、締め切りの無い初期編成に締め切りを入れるときに使う。
  //    4→5 でセット選択へ差し替わるので、新しいリーグには出てこない
  initial_tryout: 6,
  contract: 6,
  tryout: 6,
  offseason: 6,
  camp: 0,
};

/** JSTでの曜日（0=日曜 … 6=土曜） */
export function jstWeekday(iso) {
  return new Date(new Date(iso).getTime() + 9 * 3600000).getUTCDay();
}

/**
 * 指定した曜日の0時（JST）のうち、`now` より後で一番近いものを返す。
 * ⚠ `now` がちょうどその曜日の0時でも、**次の週**を返す（先へ進むため）。
 */
export function nextWeekdayStart(now, weekday) {
  const ms = new Date(now).getTime();
  requireOnline(Number.isFinite(ms), '時刻が不正です');
  const jst = new Date(ms + 9 * 3600000);
  const midnight =
    Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth(), jst.getUTCDate()) -
    9 * 3600000;
  const diff = (weekday - jst.getUTCDay() + 7) % 7 || 7;
  return new Date(midnight + diff * 86400000).toISOString();
}

/**
 * 締め切りまでに最低限残す時間（時間）。足りなければ翌週の同じ締め切りにする。
 *
 * ⚠ **リーグの最初の手続きに付けること**。いまの最初の手続きは初期メンバー選択
 *    （`pack_select`）。`initial_tryout` は 3→4 の移行でしか出てこない古い形で、
 *    以前はそちらにしか付いておらず、土曜の夜にリーグを作ると数分で締め切られて
 *    全員が標準のセットになっていた。
 */
export const MIN_PHASE_HOURS = {
  pack_select: 12,
  initial_tryout: 12,
};

/**
 * 担当の曜日を過ぎてから開いた手続きに与える猶予（時間）。
 *
 * ⚠ **ストーブリーグの3つは同じ土曜に並んでいる**。契約更改が日曜0時の
 *    締め切りまでかかると、続くトライアウトは日曜に開く。そのまま
 *    「次の日曜0時」を締め切りにすると**丸1週間待つ**ことになり、
 *    シーズンの曜日も1週ずれる（以前は実際にそうなっていた）。
 *    担当の曜日を過ぎていたら翌週を待たせず、この時間で締める。
 *    トライアウト12時間＋オフシーズン4時間で日曜のうちに収まり、
 *    キャンプは従来どおり月曜0時に締まる。
 */
export const LATE_PHASE_GRACE_HOURS = {
  contract: 12,
  tryout: 12,
  offseason: 4,
};

/**
 * 手続きが閉じる時刻＝**担当曜日の0時から何時間後か**（JST）。
 *
 * ⚠ **土曜の3つで土曜（32ターン）を分け合うこと**。以前はどれも「翌日0時」を
 *    締め切りにしていたので、契約更改が締め切りまでかかると続くトライアウトは
 *    日曜に開き、キャンプの32ターンを食っていた。実測で
 *    **ストーブリーグ52ターン・キャンプ8ターン**になっていた（本来 32 / 32）。
 * ⚠ 担当日の合計が24時間（32ターン）を超えないこと。超えると次の曜日の枠が
 *    削られる。
 * ⚠ ここを動かすと**考える時間の長さ**が変わる。非同期で遊ぶゲームなので、
 *    短くしすぎると寝ている間に標準案で決まる。
 */
export const PHASE_WINDOW_HOURS = {
  // 土曜（ストーブリーグ）= 32ターン
  contract: 12, //  0:00〜12:00（16ターン）
  tryout: 21, // 12:00〜21:00（12ターン）
  offseason: 24, // 21:00〜24:00（4ターン）
  // 日曜（キャンプ）= 32ターン
  camp: 24,
  // 開幕前の初期メンバー選択は1日まるごと使う
  pack_select: 24,
  initial_tryout: 24,
};

/**
 * フェーズの締め切り。担当曜日の0時 ＋ `PHASE_WINDOW_HOURS`（JST）。
 * 担当が決まっていないフェーズ（初期編成）は `null`＝待ち続ける。
 * 担当の曜日を過ぎてから開いたときは `LATE_PHASE_GRACE_HOURS` だけ待つ。
 */
export function phaseDeadlineAt(kind, now) {
  const weekday = PHASE_WEEKDAY[kind];
  if (weekday === undefined) return null;
  const windowHours = PHASE_WINDOW_HOURS[kind] ?? 24;
  const ms = new Date(now).getTime();
  // ⚠ **担当曜日の0時から数えること**。「翌日0時」だと、土曜の3つが全部
  //    同じ時刻を締め切りにしてしまい、順番に開く2つ目以降が日曜へはみ出す
  let close =
    new Date(nextWeekdayStart(now, weekday)).getTime() -
    7 * 86400000 +
    windowHours * 3600000;
  while (close <= ms) close += 7 * 86400000;
  let regular = new Date(close).toISOString();
  const grace = LATE_PHASE_GRACE_HOURS[kind];
  // ⚠ 初期編成は最初の手続きで、ドラフトの希望を考える時間が要る。土曜の夜に
  //    リーグを作ると締め切り（日曜0時）まで数分しかなく、全員が標準案で
  //    決まっていた。短すぎるときは翌週の日曜0時にする（全員が決めれば待たずに進む）
  const minimum = MIN_PHASE_HOURS[kind];
  if (minimum && new Date(regular).getTime() - ms < minimum * 3600000)
    regular = new Date(new Date(regular).getTime() + 7 * 86400000).toISOString();
  // 締め切りが5日以上先＝担当の曜日を過ぎた直後に開いた（遅れて開いた）
  if (grace === undefined || new Date(regular).getTime() - ms < 5 * 86400000)
    return regular;
  return new Date(ms + grace * 3600000).toISOString();
}

/**
 * キャンプが終わったあと、新シーズンの最初の試合を進める時刻。
 *
 * ⚠ **開幕は月曜0時に揃える**。以前はキャンプが決まった次の正時に始めていたため、
 *    全員が早く決めると火曜に開幕して、シーズン（160ターン）の終わりも
 *    土曜にずれ込んでいた（ストーブリーグの土曜とぶつかる）。
 * ⚠ 月曜に入ってから決まった（締め切りの月曜0時の自動決定を含む）ときは、
 *    次の週まで待たせず次の刻み（45分ごと）から始める。
 */
export function seasonStartAt(now) {
  return jstWeekday(now) === 1
    ? nextProgressionAt(now)
    : nextWeekdayStart(now, 1);
}
