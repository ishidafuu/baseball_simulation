import { markHeavyBall } from '../game/heavyBall.js';
import { generateRosterPacks, LEGACY_PACK_STYLE } from './rosterPack.js';
import { createCoaches, upgradeCoach } from './coaches.js';
import { nextMemberIndex } from './membership.js';
import { teamSplitsOf } from './recordStats.js';
import { clampOverCap } from '../utils/constants.js';
import { fillPlayerOrigin } from '../season/playerOrigin.js';
import { withSeededRandom, hashSeed } from '../game/rng.js';
import {
  ONLINE_SCHEMA,
  ONLINE_ENGINE_VERSION,
  engineRank,
  isCurrent,
  requireOnline,
  phaseDeadlineAt,
} from './shared.js';

// ============================================================
// 保存されたリーグを、いまのコードが読める形へ直す。
//
// 【なぜ要るか】オンラインは**保存が1つしかない**。一人用のように
// 「古いセーブを開かなければいい」が通じず、形を変えた瞬間にリーグが読めなくなり、
// 作り直す＝全員の成績が消える、しか選べなかった。実際それを一度やっている。
//
// 【書き方】`ONLINE_SCHEMA` を上げたら、**同じコミットでここに1段足す**。
// 検査が「段が1つずつ繋がっていて、最後が `ONLINE_SCHEMA` と一致すること」を
// 見ているので、足し忘れるとハーネスが落ちる。
//
//   { from: 2, to: 3, note: '采配の条件設定を足した',
//     apply(league) { for (const t of Object.values(league.game.teams)) t.x ??= {}; } }
//
// ⚠ **足すだけの変更にすること**。既存の項目の意味を変えると、ここで
//    書き直せない（古い値から新しい値を作れない）。
// ⚠ `apply` は **league を直接書き換える**。呼ぶ側が複製を渡す。
// ⚠ `apply` は**同じリーグに2回当たらない**前提で書かない。途中で失敗したときに
//    やり直せるよう、`??=` のように**何度当てても同じ結果**になる書き方にする。
// ⚠ 読む側が「無ければ出さない」と決めてある項目は、版を上げずに足したものがある
//    （試合の記録の回ごとの得点・サヨナラ・決勝打、名簿の直近5試合・連続試合安打、
//    ビューの連勝・連敗。版8のとき）。過去の試合から作り直せないので、段を足しても空のまま。
//    **読む側が無いときを扱えない項目**を足すときは、必ず版を上げて段を足す。
// ============================================================

/**
 * これより前の版は作り直すしかない。
 * ⚠ 1（固定4球団・2人）から 2（2部制12球団・招待制）へは**移行できない**。
 *    4球団から12球団を作れないし、CPUの8球団の選手も存在しない。
 */
export const OLDEST_MIGRATABLE = 2;

/** 版を1つずつ上げる手順。⚠ 順番に並べ、飛ばさないこと */
export const MIGRATIONS = [
  {
    from: 2,
    to: 3,
    note: '招待コードを廃止した',
    apply(league) {
      // ⚠ 消すだけ。参加の可否は `assertCanJoin` が見るようになったので、
      //    残っていても害は無いが、読む人が「まだ要るのか」と迷う
      delete league.invites;
    },
  },
  {
    from: 3,
    to: 4,
    note: '検証モードと、初期編成の締め切りを足した',
    apply(league, { now }) {
      // ⚠ 既定はOFF。ONのままだと管理者が好きな時に試合を進められてしまう
      league.testMode ??= false;
      // ⚠ **締め切りの無い手続きを残さないこと**。初期編成には締め切りが
      //    無かったので、1人が決めないだけでリーグが永久に止まっていた。
      //    止まったままのリーグを、移行のときに時間で進む形へ直す
      if (league.phase && !league.phase.deadline)
        league.phase.deadline = phaseDeadlineAt(league.phase.kind, now);
    },
  },
  {
    from: 4,
    to: 5,
    note: '初期編成を初期メンバー選択に置き換えた',
    apply(league, { now }) {
      // ⚠ 置き換えたのは**開幕前の手続き**だけ。すでに開幕しているリーグは
      //    名簿が揃っているので何もしない。
      // ⚠ 印を付けるだけでは駄目。初期編成の画面も、それを解決する処理も
      //    もう無いので、**手続きそのものを選択へ差し替える**。
      //    残したままだと、締め切りが来ても解決できずリーグが止まる。
      if (league.phase?.kind !== 'initial_tryout') return;
      // ⚠ この段は版1の作り方のまま固定する（段の意味を後から変えない）
      league.packs = generateRosterPacks((league.seed ?? 0) + 7, {
        style: LEGACY_PACK_STYLE,
      }).map((pack) => ({
        ...pack,
        takenBy: null,
      }));
      league.phase = {
        id: `${league.season.year}:pack_select`,
        kind: 'pack_select',
        // 元の締め切りを引き継ぐ（移行で待ち時間を延ばさない）
        deadline: league.phase.deadline || phaseDeadlineAt('pack_select', now),
        submissions: {},
        packIds: league.packs.map((p) => p.id),
      };
    },
  },
  {
    from: 5,
    to: 6,
    note: '球団間のトレードを足した',
    apply(league) {
      // ⚠ 置き場を作るだけ。古いリーグには進行中のトレードが無いので空でよい。
      //    `??=` にしてあるのは、途中で失敗してやり直しても同じ結果になるため
      league.trades ??= [];
      league.tradeSeq ??= 0;
    },
  },
  {
    from: 6,
    to: 7,
    note: '1ターンを45分にし、120試合・3連戦の日程にした',
    apply(league) {
      // ⚠ **進行中のシーズンは、組んだ日程のまま終わらせる**。保存されている
      //    日程は 120ターン・100試合（5試合に1休）なので、新しい
      //    `SEASON_TURNS`（160）で数えると画面のターン表記が日程と食い違う。
      //    ここで古い値を書き留め、次の年度更新で `createSchedule` が
      //    新しい値に入れ替える。
      // ⚠ `gamesPerSeason` は触らない（規定打席の基準で、既に入っている）
      const settings = league.season?.settings;
      if (settings) settings.seasonTurns ??= 120;
      // ⚠ 次の進行時刻は45分刻みの枠に乗っていない。入れ直さないと、
      //    次の1回だけ最大59分ずれる（`nextProgressionAt` は「今より後の
      //    最初の枠」なので、以降は自然に揃う）
      league.nextAdvanceAt = null;
    },
  },
  {
    from: 7,
    to: 8,
    note: '初期メンバーのセットを型ごとに変え、キャンプの伸びを残すようにした',
    apply(league) {
      // ⚠ **途中参加でセットを待っている人は、配られたときの作り方のまま**。
      //    セットは種から作り直すので、版を書き留めないと新しい作り方で
      //    作り直され、選んだセットの中身が入れ替わる
      for (const member of league.members || [])
        if (member.packSeed) member.packStyle ??= LEGACY_PACK_STYLE;
      // キャンプの伸び（`phase.camp[人].last` / `gains`）は足すだけ。
      // 無ければ画面に出さないので、ここで作らない
    },
  },
  {
    from: 8,
    to: 9,
    note: '年代記（節目の記録・引退・裏の大会）と、年度の記録の部分け・昇降格を足した',
    apply(league) {
      // ⚠ 置き場を作るだけ。節目と引退はこの版から先のぶんだけ残る（過去の試合から
      //    作り直さない）。球団史・歴代記録は `league.records` から数えるので過去の年も出る。
      // ⚠ 過去の年度の記録（`history[]`）には部分け（`leagues`）と昇降格（`moves`）が無い。
      //    作れない（昇降格の通知は20件で切れる）ので、無いまま。球団史はその年の部と順位を空欄にする
      league.chronicle ??= { milestones: [], retired: [], world: [] };
    },
  },
  {
    from: 9,
    to: 10,
    note: '指導者（監督・投手コーチ・野手コーチ）と、人の球団の任せ方を足した',
    apply(league) {
      // ⚠ 顔ぶれはリーグの種から作る（何度当てても同じ人たち）。席は全球団3人で始める。
      //    通算はこの版から先のぶんだけ残る（過去の年に誰が監督だったかは作らない）
      if (!league.coaches?.people) league.coaches = createCoaches(league);
      // 人の任せ方（`member.staffModes`）は**作らない**。無ければ既定の「意見を聞く」
      //  （`coaches.js` の `staffModesOf`）。保存に書くのは人が変えたときだけ
    },
  },
  {
    from: 10,
    to: 11,
    note: 'キャンプのサブ練習に対象（球種・守備位置）を足した',
    apply(league) {
      // ⚠ **足すだけの変更**。対象を持たない古い指示は、これまでどおり中で
      //    選ばれる（`executeSubTraining` の既定）。書き直すものは無い。
      // ⚠ 置き場だけ作っておく。無いまま `plan.subTarget[id]` を読む側が
      //    増えると、古い保存でだけ落ちる
      for (const state of Object.values(league.phase?.camp || {}))
        if (state?.plan) state.plan.subTarget ||= {};
    },
  },
  {
    from: 11,
    to: 12,
    note: '指導者にビジョン（攻めの型・守りの型・時間軸）・育成観・語り口を足した',
    apply(league) {
      // ⚠ **足すだけ**。考え方（`views`）は変えないので、試合の采配はこれまでと同じ。
      //    ビジョンは今の考え方・好み・得意分野から読み取る（`upgradeCoach`。考え方と
      //    逆の型は選ばない）。ビジョンはオフの選び方（トライアウト・退団・トレードで若手を
      //    見るか、好む選手の重み）とキャンプの方針に効くので、CPU の球団の一部は
      //    オフに選ぶ人・キャンプの方針が少し変わる（能力や試合への上乗せは無い）。
      //    称号の「部で1位」の印（通算の行の `leads`）は、この版から先の年だけに付く
      for (const coach of Object.values(league.coaches?.people || {}))
        upgradeCoach(coach, league.seed);
    },
  },
  {
    from: 12,
    to: 13,
    note: '人どうしの関わり（あなたへのお知らせ・取引の記録・最後に来た時刻・予告先発・練習試合・ひとこと）を足した',
    apply(league, { now }) {
      // ⚠ **足すだけ**。試合・能力・名簿には触らない。取引の記録と練習試合は空から始める
      //    （過去のトレードは選手の経歴 `careerHistory` にしか残っていない）
      league.transactions ??= [];
      league.exhibitions ??= [];
      // ⚠ 参加の通し番号（セットの種）。無いと、球団をCPUに戻した後に入った人が
      //    残っている人と同じ種になる（`nextMemberIndex`。版13のリーグは参加のときにも数え直す）
      league.memberSeq ??= nextMemberIndex(league);
      for (const member of league.members || []) {
        member.inbox ??= [];
        // ⚠ **来た時刻の無い人は今の時刻にする**。無いままでも留守にはしない作り（`isAwayAt`）だが、
        //    入れておかないと、この版の前から来ていない人がいつまでも留守にならない
        member.lastSeenAt ??= now;
      }
    },
  },
  {
    from: 13,
    to: 14,
    note: '終わった年の、途中で球団を移った選手の球団ごとの成績を記録に足した（終わった年の試合の記録を別に保存するため）。参加した年（joinedYear）は、これから参加する人にだけ入る',
    apply(league) {
      // ⚠ **足すだけ**。終わった年（今季より前）だけ。今季は年度更新で作る（`freezeComparison`）
      for (const season of Object.values(league.records?.seasons || {}))
        if (Number(season?.year) < league.season?.year) season.teamSplits ??= teamSplitsOf(season);
    },
  },
  {
    from: 14,
    to: 15,
    note: '上限を超えて保存された能力（体力118など）と疲労（2000超）を上限へ丸めた。能力の上限は99にそろえた（キャンプだけ100だった）',
    apply(league) {
      // ⚠ 上限が無かった頃の名簿に残っている値だけを下げる（何度当てても同じ。`clampOverCap`）
      for (const team of Object.values(league.game?.teams || {}))
        for (const p of team?.players || []) clampOverCap(p);
    },
  },
  {
    from: 15,
    to: 16,
    note: '試合記録に回ごとの攻撃（打席の順）を足した',
    apply() {
      // ⚠ **足す方向だけの変更**。新しい試合の箱には `plays` が入る（`recordedStats.mjs` の
      //    `inningPlaysOf`）。前からある試合には打席の記録そのものが残っていないので
      //    作れない。画面はその試合だけ「回ごとの攻撃」を出さない（`GameHistory.jsx`）。
      //    ここで消したり作ったりするものは無いので、段は版を上げるだけ。
    },
  },
  {
    from: 16,
    to: 17,
    note: 'プロ指名の記録に、指名した時点の能力を足した',
    apply() {
      // ⚠ **足す方向だけの変更**。これからの指名には能力の写しが入る
      //    （`server/proDraft.mjs` の `draftSnapshot`）。前からある指名は選手が
      //    名簿から消えていて写しを作れないので、画面はその行の名前を押せないままにする。
      //    ここで作るものは無いので、段は版を上げるだけ。
    },
  },
  {
    from: 17,
    to: 18,
    note: '初期セットの選手に出身（高校・大学）を付けた',
    apply(league) {
      // ⚠ いしだ 2026-11-20「初期メンバーにも、高校や大学のラベル付けをしてほしいです」。
      //    これから作るセットは生成のときに付く（`playerFactory.js` の `createCandidatePlayer`）。
      //    **前からあるリーグはここで付ける**（付けないと、いま遊んでいるリーグだけ空のまま）。
      // ⚠ 出身が分かっている選手（高校・大学から入った選手）は触らない（`fillPlayerOrigin`）。
      // ⚠ **選手ごとに種を決めて引く**。移行をやり直しても同じ学校になる
      //    （バックアップから戻したときに出身が変わらない）
      for (const team of Object.values(league.game?.teams || {}))
        for (const p of team?.players || [])
          withSeededRandom(hashSeed(`origin:${p.id}`), () => fillPlayerOrigin(p));
    },
  },
  {
    from: 18,
    to: 19,
    note: '救援の「同じ役割の中の順番」を保存に足した',
    apply() {
      // ⚠ **足す方向だけの変更**（`team.pitchingRotation.pitcherOrder`）。
      //    無い球団は名簿の並び＝今までの順で動く（`lineupTactics.mjs` の `reliefOrderOf`）。
      //    次に投手起用を保存したときに入るので、ここで作るものは無い
    },
  },
  {
    from: 19,
    to: 20,
    note: '試合記録の打席の行に、塁の走者と打球の向き・飛距離・角度を足した（打席速報）',
    apply() {
      // ⚠ **足す方向だけの変更**。新しい試合の行は5つ目から打席速報の分を持つ
      //    （`recordedStats.mjs` の `liveFields`）。前からある試合の行は4つまでのままで、
      //    画面はその試合だけ打席速報を出さない（`look/playByPlay.js` の `hasLivePlays`）。
      //    作れるものは無いので、段は版を上げるだけ。
    },
  },
  {
    from: 20,
    to: 21,
    note: '打撃フォーム（オープン/スクエア/クローズ）を保存に足した',
    apply() {
      // ⚠ **足す方向だけの変更**（選手の `battingStance`）。無い選手は名前とIDから
      //    決まった既定（スクエア50%/オープン25%/クローズ25%）で動く
      //    （`src/game/batterZone.js` の `battingStanceOf`）。キャンプの「フォーム改造」で
      //    変えたときだけ載るので、ここで作るものは無い。
      // ⚠ 既定を**ここで書き込んではいけない**。書き込むと全選手ぶんセーブが増えるうえ、
      //    名前から導く仕組みと二重になる
    },
  },
  {
    from: 21,
    to: 22,
    note: '球団のロゴと色を保存に足した',
    apply() {
      // ⚠ **足す方向だけの変更**（球団の `logo`。`src/online/look/logoData.js` の保存の形）。
      //    無い球団は、球団名と色から決まる自動のロゴで出る（`look/teamLogo.js` の `attachTeamLogos`）。
      //    人がロゴを作って保存したときだけ載るので、ここで作るものは無い。
      // ⚠ 自動のロゴを**ここで書き込んではいけない**。書き込むと、型や絵の表を直しても
      //    古いロゴのまま残る
    },
  },
  {
    from: 22,
    to: 23,
    note: '育成の的（選手）と時間軸の外れた年数（指導者）を保存に足した',
    apply() {
      // ⚠ **足す方向だけの変更**（先方要望 #6・#7）。
      //    - 選手の `campAim`（`{ stat, mode, since }`）… 指導者が決めた育成の的。無い選手は
      //      次のキャンプで選ぶ（`coaches.js` の `campAim`）
      //    - 指導者の `horizonMiss`（`{ want, years }`）… 球団の状況から見た時間軸に外れた年数。
      //      無い人は0年から数える（`followHorizon`）
      //    どちらも動いたときだけ載るので、ここで作るものは無い
    },
  },
  {
    from: 23,
    to: 24,
    note: '自由契約の選手（シーズン中の獲得）の申し込み・印と、自主トレの印を保存に足した',
    apply() {
      // ⚠ **足す方向だけの変更**（先方要望 #18。`server/freeAgents.mjs`）。
      //    - リーグの `freeAgentClaims`（申し込み）・`freeAgentSigned`（週に1人の印）・
      //      `freeAgents`（芯に置く一覧）… 無ければ申し込みなし・今週はまだ・一覧なし
      //      （一覧は次の定期進行で作られる）
      //    - 選手の `freeSignedYear`（その年に自由契約で獲った）… 無ければ印なし（ふつうの値段）
      //    - プールの選手の `selfTrained`（自主トレで伸びた年）… 無ければ印なし
      //    どれも動いたときだけ載るので、ここで作るものは無い
    },
  },
  {
    from: 24,
    to: 25,
    note: '重い球（生まれつきの低回転の投手の印）を、いまの回転が20以下の投手に付けた',
    apply(league) {
      // ⚠ いしだ 2026-12-05「スピンの低い球は作ることができない。ある意味才能」「20以下に付ける」。
      //    新しく生まれる選手は作るときに付く（`src/game/heavyBall.js`）。前からいる選手は生まれたときの
      //    回転が残っていないので、**いまの回転**で決める（何度当てても同じ。印は外さない）
      for (const team of Object.values(league.game?.teams || {}))
        for (const p of team?.players || []) markHeavyBall(p);
      for (const p of league.game?.released || []) markHeavyBall(p);
    },
  },
];

// ⚠ **手順表と目標の版を差し替えられるようにしてある**。段が0本だった頃に、
//    仕組みが一度も動かないまま「できているつもり」にならないよう付けた口で、
//    今は検査が作り物の手順表（段の抜け・飛び）を渡すのに使う。
//    本番の呼び出しは引数なしで、既定の表と `ONLINE_SCHEMA` を使う。
const withDefaults = ({
  steps = MIGRATIONS,
  oldest = OLDEST_MIGRATABLE,
  target = ONLINE_SCHEMA,
  now = new Date().toISOString(),
} = {}) => ({ steps, oldest, target, now });

/** 手順表そのものの整合。⚠ 検査がここを呼ぶ（表を二重に書かないため） */
export function migrationChain(options) {
  const { steps, oldest, target } = withDefaults(options);
  const problems = [];
  let expected = oldest;
  for (const step of steps) {
    if (step.from !== expected)
      problems.push(`${expected}→ の段が無い（次は ${step.from}→${step.to}）`);
    if (step.to !== step.from + 1)
      problems.push(`${step.from}→${step.to} が1つ分でない`);
    if (typeof step.apply !== 'function')
      problems.push(`${step.from}→${step.to} に apply が無い`);
    if (!step.note) problems.push(`${step.from}→${step.to} に note が無い`);
    expected = step.to;
  }
  if (expected !== target)
    problems.push(
      `手順の終わりが ${expected} で、ONLINE_SCHEMA（${target}）と違う。版を上げたら段を足すこと`,
    );
  return { problems, reaches: expected };
}

/** いまのコードで読めるか（照合は `shared.js` の `isCurrent` 1つ） */
export { isCurrent };

/**
 * 直せるかどうかと、その理由。画面に出す文面もここで決める。
 * ⚠ **新しすぎる保存を古いコードで触らない**。巻き戻すと、新しい版で
 *    書かれた内容を落としたまま保存し直すことになる。
 */
export function migrationState(league, options) {
  const { steps, oldest, target } = withDefaults(options);
  if (!league) return { state: 'none' };
  if (isCurrent(league, target)) return { state: 'current' };
  // 計算の版: 古い番号なら移行で書き換えるだけ（計算は次の試合から新しい方法になる）。
  //   新しい番号（新しいサーバーが書いた）・読めない名前は触らない
  if (league.engineVersion !== ONLINE_ENGINE_VERSION) {
    const saved = engineRank(league.engineVersion);
    const now = engineRank(ONLINE_ENGINE_VERSION);
    if (!(saved < now))
      return {
        state: 'blocked',
        reason:
          saved > now
            ? 'サーバーより新しい計算方法で保存されています。先にサーバーを更新してください'
            : '試合の計算方法が読み取れません。リーグを作り直してください',
      };
  }
  if (!Number.isInteger(league.schema))
    return { state: 'blocked', reason: '保存の版が読み取れません' };
  if (league.schema > target)
    return {
      state: 'blocked',
      reason:
        'サーバーより新しい形式で保存されています。先にサーバーを更新してください',
    };
  if (league.schema < oldest)
    return {
      state: 'blocked',
      reason: `版${league.schema}からは移行できません。リーグを作り直してください`,
    };
  return {
    state: 'migratable',
    steps: steps.filter((s) => s.from >= league.schema),
    engine: league.engineVersion !== ONLINE_ENGINE_VERSION,
  };
}

/**
 * `league` を直接書き換えて最新の形にする。当てた段の説明を返す。
 * ⚠ 呼ぶ側は**複製に当てて、成功したら差し替える**こと。途中で例外が出た
 *    リーグを保存すると、半分だけ新しい形になって次の移行も通らなくなる。
 */
export function migrateLeague(league, options) {
  const { target, now } = withDefaults(options);
  const info = migrationState(league, options);
  if (info.state === 'current') return { applied: [], changed: false };
  requireOnline(info.state === 'migratable', info.reason || '移行できません', 409, 'version');
  const applied = [];
  for (const step of info.steps) {
    // ⚠ 段に `now` を渡す。締め切りの入れ直しのように、時刻が要る直しがある
    step.apply(league, { now });
    league.schema = step.to;
    applied.push(`${step.from}→${step.to} ${step.note}`);
  }
  if (info.engine) {
    applied.push(`計算の版 ${league.engineVersion}→${ONLINE_ENGINE_VERSION}`);
    league.engineVersion = ONLINE_ENGINE_VERSION;
  }
  requireOnline(
    isCurrent(league, target),
    '移行しても版が合いません',
    500,
    'version',
  );
  return { applied, changed: applied.length > 0 };
}
