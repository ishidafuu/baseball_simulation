import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useRead, ReadContext } from './useRead.js';
import { teamLabel, teamShort } from './gameText.js';
import { POS, posTone, posInk } from './api.js';
import { ROSTER_LIMIT, ONLINE_ROSTER_TARGETS } from './shared.js';
import { TRADE_NOTE_MAX } from './social.js';
import { TransactionsPage } from './SocialPages.jsx';
import { Page } from './Page.jsx';
import { Choice } from './Choice.jsx';
import { PYRAMID_LEAGUES, compareLeagueStanding } from './pyramidLeague.js';
import { tradeMerits, meritSummaryText } from './tradeMerit.js';
import {
  ConditionMark,
  PlayerStatsButton,
  RoleMark,
} from './PlayerPerformance.jsx';
import { formatStat } from './statsView.js';
import {
  PLAYER_GROUPS,
  PLAYER_KINDS,
  kindOf,
  pitchTypes,
} from './playerColumns.js';
import { playablePositions } from './lineupEdit.js';
import { overallScore } from './tryoutPlan.js';
import { rosterShortfall, rostersAfterTrade, tradeShortfall, shortfallText } from './trades.js';
import {
  teamThoughts,
  thoughtsText,
  factorText,
  searchCandidates,
  leagueWeakSlots,
  ROLE_LABELS,
  ROLE_FILTERS,
  AGE_FILTERS,
  OWNER_FILTERS,
} from './tradeThoughts.js';
import { rosterGroup, rosterCounts } from '../utils/constants.js';
import { AbilityValue } from '../components/AbilityValue.jsx';
import {
  TRADE_FILTERS,
  TRADE_ODDS,
  cpuTradeRule,
  reinforcePoints,
  surplusPlayers,
  TRADE_SLOTS,
  teamUsage,
  tradeOdds,
  tradeOddsBounds,
  tradeStrengthGap,
  tradeRatio,
  setTradeValues,
  givingTradeValues,
  tradeSlot,
  valueTiers,
} from './tradeSearch.js';
import { PlayerFace, TeamMark } from './look/Art.jsx';

// ============================================================
// 球団間のトレード（PC）。**出す選手ともらう選手を、同じ物差しで比べて決める**。
//
// 【意図】トレードで知りたいのは「この交換で自分の球団は良くなるか」と
//   「相手が受けそうか」。そのために要るのは
//   - 選手どうしを**同じ列**で比べられること（能力・今季成績・年齢・値段の段）
//   - いま誰が**スタメン・ローテ**か（出すと穴が空く）
//   - 交換のあと両球団の**人数と構成**がどうなるか（上限・投手/捕手/野手の条件）
//   以前は名前・年齢・守備位置のチェック一覧が2つ並ぶだけで（中で送る7行ぶん）、
//   選手の力も、交換で名簿がどうなるかも画面から分からなかった（2026-11-06 の指摘）。
//
// 【形】
//   - 守備位置ごと（投手・捕手・内野手・外野手）に、**自球団と相手の選手を
//     1枚の表**に並べる（スタメン設定と同じ「比べるための1枚の表」）。
//     列がそろうので、同じ守備位置の選手を上下で見比べられる。能力の高い順（`overallScore`）。
//   - 行を押すと交換案に入る／外れる（自球団の行＝出す、相手の行＝もらう）。
//   - 右の「交換案」に、選んだ選手と、交換後の両球団の人数・構成を出す。
//     名簿が成り立たない（投手・捕手が居なくなる、野手8人割れ、上限超え）なら
//     理由を出して提案できなくする。
//   - 届いた提案・出した提案は、中身を同じ列の表で比べ、交換後の名簿も出す。
//
// ⚠ 名簿が成り立つかの判定は**サーバーと同じ関数**（`trades.js` の
//    `rosterShortfall` / `rostersAfterTrade`）を使う。画面で別の式を書くと
//    規則が2か所になる。最終の判断はサーバー（`assertTradeAllowed`）で、
//    断られたらその理由が出る。
// ⚠ 並べ替えは `overallScore`（トライアウトの画面と同じ目安）。数字は出さない（アプリと同じ。
//    「総合」はCPUの値段と別物で、並べると交渉の目安を取り違える）。代わりに値段の段を出す。
// ⚠ **補強から探す**（`ReinforcePanel`）と **CPUの見込み**（`OddsMeter`）はアプリと同じ式
//    （`tradeSearch.js` ⇔ `mobile/shared/.../TradeSearch.kt`）。
// ⚠ 相手がCPU球団なら、**相手の考えていること**（`ThoughtsPanel`。弱い持ち場・
//    出しやすい括り・出し渋る括り）を交換案の脇に出す。式は `tradeThoughts.js` で、
//    **CPUが実際に使っている値**（戦力の開きと出し渋りの上乗せ）から作る。
// ⚠ **相手はCPU球団でもよい**。CPUはその場で答える（受ける／逆提案／断る）。
//    以前は参加者の球団だけを相手にしていて、1人で遊んでいる間はトレードが
//    まったく使えなかった。どちらが人でどちらがCPUかは札に出す（返事が返る
//    までの時間が全く違う）。
// ⚠ 相手の名簿は**その場で取りに行く**（`useRead('team')`）。12球団ぶんを
//    いつもビューに載せると重い。
// ⚠ 逆提案は1回だけ（`trades.js` の `canCounter`）。
// ⚠ **成立につながる操作（提案・逆提案・成立させる）は確認を1段挟む**（`DealConfirm`）。
//    CPU球団は提案した瞬間に受けることがあり、成立は取り消せない。以前は押した瞬間に
//    選手が入れ替わり、出たのも「保存しました」だけで、受けたのか断ったのかも分からなかった。
//    確認には出す・もらう選手の名前と、片側が空ならその注意を出す。
// ⚠ **相手の答えを文で出す**（`offerResultText` / `respondResultText`）。CPUの答え
//    （受けた・逆提案・断った）は命令の返事に直には載らないので、送る前と後のビューを
//    比べて言い分ける（新しい提案が残っていれば逆提案か相手の返事待ち、残っていなければ成立）。
//    断ったときはサーバーが理由を返す（`openTrade`）。
// ============================================================

const GROUPS = PLAYER_GROUPS;
const KINDS = PLAYER_KINDS;
const byOverall = (a, b) => overallScore(b) - overallScore(a);

/**
 * 相手の名簿。⚠ 選んだ相手のものだけ取りに行く。
 * ⚠ **読み直しの間は前の名簿を出し続けること**。`useRead` は読み直すたびに
 *    中身を空にするので、そのままだと画面の更新のたびに相手の表が
 *    「読んでいます…」に変わり、押そうとした行が消える（実測でちらついた）。
 */
function usePartnerRoster(view, partner) {
  const read = useRead(partner ? 'team' : null, {
    team: partner,
    revision: view.revision,
  });
  const last = useRef(null);
  const fresh = read.data?.teamName === partner ? read.data.roster : null;
  if (fresh) last.current = { partner, roster: fresh };
  const freshInfo = read.data?.teamName === partner ? read.data : null;
  if (freshInfo && last.current) last.current.info = freshInfo;
  const roster =
    fresh || (last.current?.partner === partner ? last.current.roster : null);
  const info =
    freshInfo || (last.current?.partner === partner ? last.current.info : null);
  return { roster, info, error: roster ? '' : read.error };
}

/**
 * リーグ全球団の名簿（自球団も。値段 `tradeValue` は球団の読み込みにだけ載る）。
 * ⚠ 補強ポイントと候補は11球団ぶんを比べるので、全部を読む。読めた球団から順に出し、
 *    全部を待たない（以前のアプリは読み終わるまで順位が出ず、最初の数秒は何も分からなかった）。
 * ⚠ 読みは覚え（`readCache.js`）を通すので、相手を選んだときの `usePartnerRoster` と
 *    同じ通信を2回しない（問い合わせの形 `{ team, revision }` をそろえている）。
 */
function useLeagueRosters(view) {
  const read = useContext(ReadContext);
  const names = useMemo(() => view.teamNames || [], [view.teamNames]);
  const revision = view.revision;
  const peekAll = () =>
    Object.fromEntries(
      names
        .map((team) => [team, read?.peek?.('team', { team, revision })])
        .filter(([, data]) => data?.roster),
    );
  const [teams, setTeams] = useState(peekAll);
  const [failed, setFailed] = useState(0);
  useEffect(() => {
    if (!read) return undefined;
    let cancelled = false;
    // ⚠ 版が変わっても、新しい版がまだ読めていない球団は前の版を持ち越す
    //    （全部消すと、日付が進むたびに「相手の考えていること」と補強ポイントが
    //    一瞬「読んでいます…」に戻ってちらついた）。読めた球団から新しい版に替わる
    setTeams((old) => {
      const fresh = peekAll();
      const kept = Object.fromEntries(
        names.filter((n) => old[n] && !fresh[n]).map((n) => [n, old[n]]),
      );
      return { ...kept, ...fresh };
    });
    setFailed(0);
    // 3本ずつ読む（12本を一度に投げると、ほかの画面の読み込みが後ろで待たされる）
    const queue = [...names];
    const worker = async () => {
      while (queue.length && !cancelled) {
        const team = queue.shift();
        try {
          const data = await read('team', { team, revision });
          if (!cancelled && data?.roster)
            setTeams((old) =>
              old[team] === data ? old : { ...old, [team]: data },
            );
        } catch {
          if (!cancelled) setFailed((n) => n + 1);
        }
      }
    };
    Promise.all([worker(), worker(), worker()]);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [read, names, revision]);
  return { teams, total: names.length, failed };
}

/**
 * リーグ全球団の弱い持ち場（`leagueWeakSlots`）。全球団を読み終えるまでは null。
 * ⚠ 補強から探すの「相手が欲しい持ち場」と、相手球団を選ぶ所の札で同じものを使う
 */
function useLeagueWeak(league) {
  return useMemo(
    () =>
      leagueWeakSlots(
        Object.fromEntries(
          Object.entries(league.teams).map(([name, data]) => [name, data.roster || []]),
        ),
        // ⚠ 読めなかった球団は待たない（待つと順位と欲しい持ち場が「読んでいます」のまま止まる）。
        //    読めた球団の中で比べる（2026-11-29 監査）
        league.total - (league.failed || 0),
      ),
    [league.teams, league.total, league.failed],
  );
}

/**
 * 値段の段（高・中・低）。⚠ 段の境目は**リーグ全員**の値段で引く（表に出ている人だけで
 * 引くと、相手を変えるたびに同じ選手の段が変わる）。自球団の選手はビューに値段が無いので、
 * 球団の読み込みから id で引く。
 */
const TierContext = createContext(() => null);

function useTierOf(league) {
  return useMemo(() => {
    const values = new Map();
    for (const data of Object.values(league.teams))
      for (const p of data.roster || [])
        if (Number.isFinite(p.tradeValue)) values.set(p.id, p.tradeValue);
    const tier = valueTiers([...values.values()]);
    const valueOf = (player) => player?.tradeValue ?? values.get(player?.id);
    return Object.assign((player) => tier(valueOf(player)), { valueOf });
  }, [league.teams]);
}

function ValueTier({ player }) {
  const tierOf = useContext(TierContext);
  const tier = tierOf(player);
  return tier ? (
    <span
      className={`online-trade-value is-${{ 高: 'high', 中: 'mid', 低: 'low' }[tier]}`}
    >
      {tier}
    </span>
  ) : (
    '—'
  );
}

const ODDS_HELP =
  'CPU球団は「受け取る選手の値段の合計が、出す選手の値段の合計の上乗せ分以上」なら受けます。' +
  '値段は素質（ドラフトと同じ見立て。若いほど高い）といまの持ち場での力を半々で見て、今季の成績で上下します。' +
  '相手が出す選手は、抜けると穴が空く主力ほど高くなります（控えが厚い持ち場なら上乗せはありません。何人かまとめてもらうと、まとめて空く穴で見ます）。' +
  'さらに、その選手が相手の球団で**持ち場の一番になれる**なら値段が上がります（控え止まりなら上がりません）。' +
  'トレードは活躍の場を与える場でもあるので、余っている選手が相手でレギュラーになれる形がいちばん通りやすくなります。' +
  'そこに監督の見る目（若手を高く見る・主力を高く見る など）が1人ずつかかるので、' +
  '境目の近くは「相手の監督しだい」です。足りないときは、あと少し（1割以内）なら、もらう選手はそのままで控えを1人足してほしいという逆提案が来ます。それより足りなければ、同じ持ち場（投手・捕手・内野・外野）の安い選手に替えた逆提案が来るか、断られます。' +
  'また、値段が釣り合っていても、交換のあとのスタメン・ローテ・中継ぎの力がそちらばかり上がる交換は断ります（弱い2人で強い1人を取る形など）。';

/**
 * 相手（CPU球団）の考えていること。⚠ 参加者の球団には出さない（人の考えは測れない）。
 *
 * ⚠ いしだ 2026-11-13「外野が欲しいのに内野を提案されたり。相手の考えていることを
 *    表示するのはどうでしょう？例えば、外野が足りない、投手が余ってるなど、そして
 *    総合点と余剰、不足、成績などから判断する」。
 * ⚠ **CPUが実際に使っている仕掛けだけを出すこと**（式は `tradeThoughts.js`）。
 *    弱い持ち場＝戦力の開き（`gapLimit`）で通りやすくなるところ、
 *    余り＝出し渋りの上乗せ（`needOf`）が乗らない選手。
 * ⚠ 相手を含む全球団の名簿が要る（順位を出すため）。読めた球団の中での順位で、
 *    読み込み中はその旨を出す（`ReinforcePanel` と同じ扱い）。
 */
function ThoughtsPanel({ partner, theirRoster, league }) {
  const others = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(league?.teams || {})
          .filter(([name]) => name !== partner)
          .map(([name, data]) => [name, data.roster || []]),
      ),
    [league?.teams, partner],
  );
  const thoughts = useMemo(
    () => (theirRoster ? teamThoughts(theirRoster, others) : null),
    [theirRoster, others],
  );
  const expected = Math.max(0, (league?.total || 0) - 1);
  const loaded = Object.keys(others).length;
  // 読めなかった球団は待たない（`useLeagueWeak` と同じ）
  const pending = loaded + (league?.failed || 0) < expected;
  if (!thoughts) return null;
  // ⚠ **1球団も読めていないうちは順位を出さない**（比べる相手が居ないと
  //    どの持ち場も1位になり、「弱い持ち場は無い」と嘘が出る）
  if (!loaded)
    return (
      <section className="online-trade-thoughts" aria-label="相手の考えていること">
        <h4>相手の考えていること</h4>
        <p className="online-muted">各球団の名簿を読んでいます…</p>
      </section>
    );
  const easy = thoughts.spares.filter((g) => g.spare > 0).slice(0, 2);
  const hold = thoughts.spares.slice().sort((a, b) => b.hurt - a.hurt)[0];
  return (
    <section className="online-trade-thoughts" aria-label="相手の考えていること">
      <h4>相手の考えていること</h4>
      <p>{thoughtsText(thoughts, teamShort(partner))}</p>
      <dl className="online-trade-thoughts-list">
        <dt>弱い持ち場</dt>
        <dd>
          {thoughts.weak.length
            ? thoughts.weak
                .map((w) => `${w.slot.label}${w.rank}位`)
                .join(' · ')
            : '無い'}
        </dd>
        <dt>出しやすい</dt>
        <dd>
          {easy.length
            ? easy.map((g) => `${g.label}${g.spare}人`).join(' · ')
            : '無い（どの選手も出し渋る）'}
        </dd>
        <dt>出し渋る</dt>
        <dd>
          {hold?.hurt
            ? `${hold.label}（主力が抜けると値段に${factorText(hold.factor)}）`
            : '無い'}
        </dd>
      </dl>
      <p className="online-muted">
        順位は{thoughts.teams}球団の中で、持ち場ごとの一番手の力を比べたものです。
        {pending && ` 名簿を読んでいます（${loaded}/${expected}）。`}
      </p>
    </section>
  );
}

/**
 * CPU球団が受けそうかの目安（3段のメーター）。⚠ 参加者の球団には出さない（人が決める）。
 * メーターの横軸は「出す値段 ÷ もらう値段」。境目はサーバーの決まり（`team.trade`）から引く。
 */
/**
 * CPUの見込みの中身（メーターと「相手へのメリット」の札で同じものを使う）。
 * `null` … 片側が空（目安を出さない）／ `{ pending: true }` … 値段を読んでいる
 */
function cpuOutlook({ rule, give, get, valueOf, roster, myRoster }) {
  if (!rule || !get.length || !give.length) return null;
  // ⚠ 出す選手は**その球団で出番があるかを乗せた値段**で見る（サーバーの `cpuDecisionFor` と
  //    同じ。いしだ 2026-11-24「もっとも得点が高いのは、余剰戦力が相手チームでレギュラーに
  //    なれる場合です」）。掛けないと、メーターが「足りない」と出したのに受けられる
  // ⚠ **もらう選手を抜いた名簿で測る**（サーバーと同じ）。何人か出すときは1人ずつ順に足した分だけ
  //    （`givingTradeValues`。サーバー・アプリと同じ関数）
  const gotIds = new Set(get.map((p) => p.id));
  const giveValues = (
    roster
      ? givingTradeValues(
          roster.filter((p) => !gotIds.has(p.id)),
          give,
          valueOf,
        )
      : give.map(valueOf)
  ).filter(Number.isFinite);
  // ⚠ もらう選手は、相手の名簿から抜けた穴の上乗せで引く（サーバーの `setValuesOf` と同じ式）。
  //    穴は**交換の後の名簿**（こちらの出す選手が入った後）で測る（要望 #12 案A）。
  //    事情を抜いた値段（`tradeBase`）が無ければ1人ずつの値段
  const getValues = (
    roster && get.every((p) => Number.isFinite(p.tradeBase))
      ? setTradeValues(roster, get, (p) => p.tradeBase, give)
      : get.map(valueOf)
  ).filter(Number.isFinite);
  if (giveValues.length < give.length || getValues.length < get.length)
    return { pending: true };
  // ⚠ 戦力の開きはサーバーと同じ式（`tradeStrengthGap`）。値段より先に見る（釣り合っても断るため）
  const gap =
    rule.gapLimit != null && roster && myRoster
      ? tradeStrengthGap(
          myRoster,
          roster,
          give.map((p) => p.id),
          get.map((p) => p.id),
        )
      : null;
  const lopsided = gap != null && gap > rule.gapLimit;
  const odds = lopsided ? 'lopsided' : tradeOdds(giveValues, getValues, rule);
  const ratio = tradeRatio(giveValues, getValues);
  const [low, high] = tradeOddsBounds(rule);
  // 値段の内訳（要望 #12 案C。サーバーが断る・逆提案のときに出す文と同じ式 `tradeShortfall`）。
  // 事情を抜いた値段: 出す選手は素の値段、もらう選手は `tradeBase`（無ければ事情こみの値段のまま）
  const sum = (list) => list.reduce((a, v) => a + Math.max(1, v), 0);
  const shortfall = tradeShortfall({
    gain: sum(giveValues),
    loss: sum(getValues),
    gainBase: sum(give.map(valueOf).filter(Number.isFinite)),
    lossBase: sum(get.map((p) => (Number.isFinite(p.tradeBase) ? p.tradeBase : valueOf(p))).filter(Number.isFinite)),
    margin: rule.margin,
  });
  return { odds, ratio, gap, lopsided, low, high, shortfall };
}

function OddsMeter({ rule, give, get, valueOf, roster, myRoster }) {
  if (!rule) return null;
  const outlook = cpuOutlook({ rule, give, get, valueOf, roster, myRoster });
  if (!outlook) {
    return (
      <div className="online-trade-odds" aria-label="CPUの見込み">
        <p className="online-muted">
          出す選手ともらう選手を選ぶと、CPU球団が受けそうかの目安が出ます。
        </p>
      </div>
    );
  }
  if (outlook.pending) {
    return (
      <div className="online-trade-odds" aria-label="CPUの見込み">
        <p className="online-muted">値段を読んでいます…</p>
      </div>
    );
  }
  const { odds, ratio, gap, lopsided, low, high, shortfall } = outlook;
  const why = odds !== 'likely' && !lopsided ? shortfallText(shortfall) : '';
  // 横軸は 0 〜 境目の上の1.5倍。はみ出したら端に止める
  const max = high * 1.5;
  const at = (v) => `${Math.min(100, Math.max(0, (v / max) * 100))}%`;
  return (
    <div
      className="online-trade-odds"
      aria-label="CPUの見込み"
      data-odds={odds}
    >
      <p className="online-trade-odds-head">
        <span>CPUの見込み</span>
        <b className={`is-${odds}`}>{TRADE_ODDS[odds]}</b>
      </p>
      <div className="online-trade-odds-bar" aria-hidden="true">
        <span className="is-short" style={{ width: at(low) }} />
        <span
          className="is-depends"
          style={{ left: at(low), width: `calc(${at(high)} - ${at(low)})` }}
        />
        <span className="is-likely" style={{ left: at(high), right: 0 }} />
        <i style={{ left: at(ratio) }} />
      </div>
      <p className="online-trade-odds-note">
        釣り合い {Math.round(ratio * 100)}%（受けるには {Math.round(low * 100)}
        〜{Math.round(high * 100)}% が境目）
      </p>
      {why && (
        <p className="online-trade-odds-note is-short" data-shortfall>
          {why}
          {rule.eyeLimit > 0 && `（目安。監督の見る目で ±${Math.round(rule.eyeLimit * 100)}% 動きます）`}
        </p>
      )}
      {lopsided && (
        <p className="online-trade-odds-note is-lopsided">
          この交換でそちらの戦力が相手より {gap.toFixed(1)} 点多く上がるので、値段が釣り合ってもこの形では受けません（{rule.gapLimit} 点まで）。値段が足りないときは、別の選手での逆提案が来ることがあります。
        </p>
      )}
      {rule.eyeNote && <p className="online-trade-odds-note">{rule.eyeNote}</p>}
      <details className="online-trade-odds-help">
        <summary>CPUの判断のしかた</summary>
        <p>{ODDS_HELP}</p>
      </details>
    </div>
  );
}

const SIDE_TEXT = { give: '出す', get: 'もらう' };

/** 選手の並びを「名前・名前」に（確認と結果の文で使う） */
const nameList = (players) => players.map((p) => p.name).join('・');
/** 結果の文の後ろに付ける「（出した選手: … ／ 来た選手: …）」 */
const dealText = (give, get) =>
  `（出した選手: ${give.length ? nameList(give) : 'なし'} ／ 来た選手: ${get.length ? nameList(get) : 'なし'}）`;

/**
 * 提案したあとの文。⚠ CPU球団の答えは返事に直には載らないので、送る前と後のビューで見分ける。
 * - 新しい提案が逆提案になって残っている → CPUの逆提案
 * - 新しい提案がそのまま残っている → 参加者の球団へ申し込んだ（相手の返事待ち）
 * - 残っていない → その場で受けた（成立）
 * 断られたときは命令が失敗して理由が返るので、ここには来ない
 */
function offerResultText({ to, give, get, before, after }) {
  const known = new Set((before?.trades || []).map((t) => t.id));
  const fresh = (after?.trades || []).find(
    (t) => !known.has(t.id) && t.mine && t.toTeam === to,
  );
  const label = teamLabel(to);
  // ⚠ CPUの逆提案は2つの形がある（要望 #12 案B）。あと少しなら、もらう選手はそのままで出す選手を1人足してほしい形
  const added = (fresh?.offer || []).filter((p) => !give.some((g) => g.id === p.id));
  if (fresh?.countered && added.length)
    return `${label}から逆提案が届きました。もらう選手はそのままで、出す選手に「${nameList(added)}」を足してくれれば受けるそうです。上の「返事が必要な提案」で、受けるか断るかを選んでください。`;
  if (fresh?.countered)
    return `${label}から逆提案が届きました。もらう選手を「${nameList(fresh.want || []) || 'なし'}」に変えてほしいそうです。上の「返事が必要な提案」で、受けるか断るかを選んでください。`;
  if (fresh)
    return `${label}へ提案しました。相手が受けた時点で成立します（返事が来るまでは取り下げられます）。`;
  // 提案が残っていないうえに、選手が実際に動いていれば成立（読み直せなかったときは決めつけない）
  const roster = after?.roster || [];
  const moved =
    give.some((p) => !roster.some((r) => r.id === p.id)) ||
    get.some((p) => roster.some((r) => r.id === p.id));
  return moved ? `${label}が受けました。トレードが成立しました${dealText(give, get)}。` : '';
}

/** 返事をしたあとの文 */
function respondResultText({ action, trade, partner, give, get }) {
  const label = teamLabel(partner);
  if (action === 'accept') return `トレードが成立しました${dealText(give, get)}。`;
  // ⚠ CPU球団からの提案への逆提案は、CPUがその場で答える（応じなければ命令が失敗して理由が出る）
  if (action === 'counter')
    return trade.fromCpu
      ? `${label}が逆提案を受けました。トレードが成立しました${dealText(give, get)}。`
      : `${label}へ逆提案を返しました。相手が受けた時点で成立します。`;
  if (trade.mine)
    return trade.countered
      ? `${label}の逆提案を断りました。この提案はなくなりました。`
      : `${label}への提案を取り下げました。`;
  return `${label}からの提案を断りました。`;
}

/**
 * 成立につながる操作の前の確認。出す・もらう選手と、成立したら取り消せないこと。
 * ⚠ 片側が空でも止めはしない（渡すだけ・もらうだけも提案はできる）が、注意を出す。
 */
function DealConfirm({ give, get, note, confirmLabel, busy, onConfirm, onBack }) {
  return (
    <div className="online-trade-confirm" role="group" aria-label="トレードの確認">
      <p className="online-trade-confirm-head">この内容でよいか確かめてください</p>
      <dl>
        <div className="is-give">
          <dt>出す</dt>
          <dd>{give.length ? nameList(give) : 'なし'}</dd>
        </div>
        <div className="is-get">
          <dt>もらう</dt>
          <dd>{get.length ? nameList(get) : 'なし'}</dd>
        </div>
      </dl>
      {!give.length && (
        <p className="online-trade-warn">
          出す選手がいません。相手の選手をもらうだけの申し込みです。
        </p>
      )}
      {!get.length && (
        <p className="online-trade-warn">
          もらう選手がいません。選手を渡すだけで、代わりの選手は来ません。
        </p>
      )}
      <p>{note}</p>
      <div className="online-actions">
        <button className="online-primary" disabled={busy} onClick={onConfirm}>
          {confirmLabel}
        </button>
        <button type="button" disabled={busy} onClick={onBack}>
          戻る
        </button>
      </div>
    </div>
  );
}

/** 直前の操作の結果（相手の答え・断られた理由）。⚠ 次の操作を始めるまで残す（帯はすぐ消える） */
function TradeResult({ result }) {
  if (!result?.text) return null;
  return (
    <p
      className={`online-trade-result ${result.ok ? '' : 'is-bad'}`}
      aria-live="polite"
    >
      {result.text}
    </p>
  );
}

function HeaderRow({ kind, lead = null }) {
  const k = KINDS[kind];
  return (
    <tr>
      <th className="online-lineup-slot" />
      {lead}
      <th className="online-lineup-person">選手</th>
      <th className="online-trade-poscell">{kind === 'pitcher' ? '投' : '守備'}</th>
      <th>年齢</th>
      <th
        className="is-sep"
        title="CPU球団がトレードで付ける値段の段（リーグ全員の上3分の1が高・下3分の1が低）。若いほど高い"
      >
        値段
      </th>
      {k.abilities.map((a, i) => (
        <th key={a.key} className={i === 0 ? 'is-sep' : ''} title={a.title}>
          {a.label}
        </th>
      ))}
      {k.stats.map((column, i) => (
        <th
          key={column.id}
          className={i === 0 ? 'is-sep is-stat' : 'is-stat'}
          title={`今季の${column.label}`}
        >
          {k.statLabel[column.id] || column.label}
        </th>
      ))}
      {kind === 'pitcher' && <th className="is-sep online-trade-pitches">変化球</th>}
    </tr>
  );
}

const columnCount = (kind) =>
  5 + KINDS[kind].abilities.length + KINDS[kind].stats.length + (kind === 'pitcher' ? 1 : 0);

/** 1人ぶんの列（自球団と相手で**同じ部品**を使う） */
function PlayerCells({ player, kind, lineup, team }) {
  const k = KINDS[kind];
  return (
    <>
      <td className="online-lineup-person">
        <PlayerFace player={player} team={team} size={24} />
        <span onClick={(e) => e.stopPropagation()}>
          <PlayerStatsButton player={player} category={k.category} group="basic" />
        </span>
        <ConditionMark player={player} />
        {/* ⚠ 起用の札は自球団だけ（相手の打順・ローテは公開していない） */}
        <RoleMark player={player} lineup={lineup} />
      </td>
      <td className="online-trade-poscell">
        {kind === 'pitcher' ? (
          player.physical?.throws === 'left' ? '左' : '右'
        ) : (
          <span
            className="online-lineup-playable"
            title="本職と、ほかに守れる位置（適性の高い順）"
          >
            <span className={`online-lineup-pos is-bench ${posTone(player.position)}`}>{POS[player.position] || '?'}</span>
            {playablePositions(player)
              .filter((e) => e.position !== player.position)
              .slice(0, 2)
              .map((e) => (
                <span key={e.position} className={posInk(e.position)}>{POS[e.position]}</span>
              ))}
          </span>
        )}
      </td>
      <td>{player.age ?? '—'}</td>
      <td className="is-sep online-trade-tier">
        <ValueTier player={player} />
      </td>
      {k.abilities.map((a, i) => (
        <td key={a.key} className={i === 0 ? 'is-sep' : ''}>
          <AbilityValue value={a.get(player)} isVel={a.isVel} isSta={a.isSta} placeholder="—" />
        </td>
      ))}
      {k.stats.map((column, i) => (
        <td key={column.id} className={i === 0 ? 'is-sep is-stat' : 'is-stat'}>
          {formatStat(column, column.get(player))}
        </td>
      ))}
      {kind === 'pitcher' && (
        <td className="is-sep online-trade-pitches" title={pitchTypes(player)}>
          {pitchTypes(player) || '—'}
        </td>
      )}
    </>
  );
}

/**
 * 選手の表。`sections` ごとに見出しの行を置き、同じ列で並べる。
 * `onToggle` があれば行を押して選ぶ（交換案に入れる／外す）。無ければ見るだけ。
 */
function TradeTable({ kind, sections, onToggle, busy }) {
  const count = columnCount(kind);
  return (
    <table className="online-lineup-table online-trade-table" data-kind={kind}>
      <thead>
        <HeaderRow kind={kind} />
      </thead>
      {sections.map((section) => (
        <tbody key={section.key} aria-label={section.label} data-side={section.side}>
          <tr className="online-lineup-group">
            <th colSpan={count}>
              {section.title}
              {section.note && <small>{section.note}</small>}
            </th>
          </tr>
          {section.players.map((player) => {
            const picked = section.picked?.includes(player.id);
            const toggle = () => !busy && onToggle?.(section.side, player.id);
            return (
              <tr
                key={player.id}
                data-player={player.id}
                className={[
                  'online-lineup-row',
                  onToggle ? '' : 'is-static',
                  picked ? `is-picked is-${section.side}` : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onClick={onToggle ? toggle : undefined}
              >
                <td className="online-lineup-slot">
                  {onToggle ? (
                    <button
                      type="button"
                      className="online-trade-toggle"
                      aria-pressed={!!picked}
                      aria-label={`${player.name}を${SIDE_TEXT[section.side]}選手に${picked ? 'しない' : 'する'}`}
                      disabled={busy}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggle();
                      }}
                    >
                      {picked ? SIDE_TEXT[section.side] : '＋'}
                    </button>
                  ) : (
                    <span className={`online-trade-chip is-${section.side}`}>
                      {SIDE_TEXT[section.side]}
                    </span>
                  )}
                </td>
                <PlayerCells player={player} kind={kind} lineup={section.lineup} team={section.team} />
              </tr>
            );
          })}
          {!section.players.length && (
            <tr>
              <td colSpan={count} className="online-muted online-trade-empty">
                {section.empty || 'この守備位置の選手は居ません。'}
              </td>
            </tr>
          )}
        </tbody>
      ))}
    </table>
  );
}

/** 交換のあとの1球団の人数と構成。⚠ 条件はサーバーと同じ `rosterShortfall` */
function TeamImpact({ name, own, before, after }) {
  const was = rosterCounts(before);
  const now = rosterCounts(after);
  const problems = rosterShortfall(after);
  return (
    <div
      className={`online-trade-impact-team ${problems.length ? 'is-bad' : ''}`}
      data-team={name}
    >
      <h4>
        <TeamMark team={name} size={18} />
        {teamShort(name)}
        <small>{own ? '自球団' : '相手'}</small>
      </h4>
      <p className="online-trade-impact-size">
        {before.length === after.length ? (
          <>{after.length}人</>
        ) : (
          <>
            {before.length} → <b>{after.length}</b>人
          </>
        )}
        <small> / 上限{ROSTER_LIMIT}</small>
      </p>
      <ul>
        {GROUPS.map((g) => {
          const delta = now[g.id] - was[g.id];
          return (
            <li
              key={g.id}
              className={delta > 0 ? 'is-up' : delta < 0 ? 'is-down' : ''}
              title={`${g.label}（目安 ${ONLINE_ROSTER_TARGETS[g.id]}人）`}
            >
              {g.short}
              {delta ? (
                <>
                  {was[g.id]}→<b>{now[g.id]}</b>
                </>
              ) : (
                now[g.id]
              )}
            </li>
          );
        })}
      </ul>
      {problems.length > 0 && (
        <p role="alert" className="online-trade-problem">
          {problems.join('・')}
        </p>
      )}
    </div>
  );
}

/** 交換のあとの両球団。⚠ 相手の名簿が読めるまでは出さない（数えられない） */
function Impact({ view, partner, theirRoster, giveIds, getIds }) {
  if (!theirRoster) return null;
  const myRoster = view.roster || [];
  const after = rostersAfterTrade(myRoster, theirRoster, giveIds, getIds);
  return (
    <div className="online-trade-impact" aria-label="交換のあとの名簿">
      <TeamImpact name={view.teamName} own before={myRoster} after={after.from} />
      <TeamImpact name={partner} before={theirRoster} after={after.to} />
    </div>
  );
}

/** 届いた提案の「相手へのメリット」は他球団の名簿を読まない（弱い持ち場の順位を出さない） */
const NO_OTHERS = {};
const ODDS_TONE = { likely: 'good', depends: 'plain', short: 'bad', lopsided: 'bad' };

/**
 * 相手に与えるメリット（いしだ 2026-11-24「選手を配置したときに相手に与えるメリットを表示してください」）。
 * 出す選手ごとに、相手での役割（一番手・ローテ・抑え・控え）と、今の一番手との差・弱い持ち場を補うか・
 * 戦力の上がりを札で出し、交換全体の相手の戦力の増減を添える。式は `tradeMerit.js`（アプリと同じ）。
 * ⚠ 相手の名簿が読めるまでは出さない。`others` は相手以外の球団の名簿（弱い持ち場の順位。無ければ順位を出さない）。
 * ⚠ CPU球団なら、CPUの見込み（`cpuOutlook`。メーターと同じ）も札にして並べる
 */
function MeritPanel({ theirRoster, give, getIds, others, outlook = null, partner }) {
  // ⚠ 選手の並びは描くたびに作り直されるので、id の並びで覚える
  const giveKey = give.map((p) => p.id).join(',');
  const getKey = getIds.join(',');
  const merits = useMemo(
    () => (theirRoster ? tradeMerits(theirRoster, give, getIds, others) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [theirRoster, giveKey, getKey, others],
  );
  if (!merits) return null;
  const tags = [...merits.tags];
  if (outlook && !outlook.pending)
    tags.push({ text: `CPUの見込み: ${TRADE_ODDS[outlook.odds]}`, tone: ODDS_TONE[outlook.odds] });
  return (
    <section className="online-trade-merit" aria-label="相手へのメリット">
      <h4>
        {teamShort(partner)}へのメリット
        <small>出す選手が相手でどう使われるか</small>
      </h4>
      {merits.players.length ? (
        <ul>
          {merits.players.map((m) => (
            <li key={m.id} data-player={m.id}>
              <b>{m.name}</b>
              <span className="online-trade-merit-tags">
                {m.tags.map((t) => (
                  <span key={t.text} className={`online-trade-merit-tag is-${t.tone}`}>
                    {t.text}
                  </span>
                ))}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="online-muted">出す選手を選ぶと、相手での役割と得が出ます。</p>
      )}
      {tags.length > 0 && (
        <div className="online-trade-merit-total">
          <span className="online-trade-merit-tags">
            {tags.map((t) => (
              <span key={t.text} className={`online-trade-merit-tag is-${t.tone}`}>
                {t.text}
              </span>
            ))}
          </span>
          <p className="online-muted">{meritSummaryText(merits)}</p>
        </div>
      )}
    </section>
  );
}

/** 部ごとの球団の並び（順位の順） */
function leagueGroups(view) {
  const names = view.teamNames || [];
  const standing = new Map((view.standings || []).map((s) => [s.team, s]));
  const rows = names.map((team) => standing.get(team) || { team, wins: 0, losses: 0, draws: 0 });
  return PYRAMID_LEAGUES.map((league) => ({
    id: league.id,
    name: league.name,
    rows: rows
      .filter((r) => view.teamLeagues?.[r.team] === league.id)
      .sort(compareLeagueStanding)
      .map((r, i) => ({ ...r, place: standing.has(r.team) ? i + 1 : null })),
  })).filter((g) => g.rows.length);
}

/**
 * 相手の球団を選ぶ（PC）。部（1部・2部）の見出しで分け、球団マークと球団名のそろったカードの格子に並べる
 * （いしだ 2026-11-24「相手球団の並びが文字だけ且つ並びも整列していないため、見えにくい」）。
 * ⚠ マークは**新しい見た目が切でも出す**（`TeamMark` の `always`。切のときは新しい字を読まない）。
 * ⚠ **どちらが人でどちらがCPUか分かるようにする**（札。返事が返るまでの時間が全く違う）。
 *    読み上げの名前は「球団名（CPU）」のまま（検査もこれで探す）。
 * ⚠ 自球団も同じ格子に置く（押せない）。6球団ずつの段がそろい、自分がどの部か分かる
 * ⚠ ボタン列には `role="group"` と「相手の球団」の名前を付ける（`Choice` と同じ決まり）
 */
function PartnerPicker({ view, partners, humans, league, value, disabled, onChange }) {
  const groups = leagueGroups(view);
  const owners = view.teamOwners || {};
  // 各球団の弱い持ち場（要望 #11。補強から探すの「相手が欲しい持ち場」と同じ）
  const weak = useLeagueWeak(league || { teams: {}, total: 0 });
  const loadedTeams = Object.keys(league?.teams || {}).length;
  return (
    <div className="online-trade-partners" role="group" aria-label="相手の球団">
      <span className="online-choice-label">相手の球団</span>
      {groups.map((g) => (
        <div key={g.id} className="online-trade-partner-league">
          <h3>{g.name}</h3>
          <div className="online-trade-partner-grid">
            {g.rows.map((r) => {
              const own = r.team === view.teamName;
              const human = own || humans?.has(r.team);
              const record = `${r.wins}勝${r.losses}敗${r.draws ? `${r.draws}分` : ''}`;
              const body = (
                <>
                  <TeamMark team={r.team} size={34} always className="online-trade-partner-mark" />
                  <span className="online-trade-partner-text">
                    <b>{teamLabel(r.team)}</b>
                    <small>
                      <span className={`online-trade-partner-kind is-${own ? 'own' : human ? 'human' : 'cpu'}`}>
                        {own ? '自球団' : human ? owners[r.team] || '参加者' : 'CPU'}
                      </span>
                      {r.place ? `${r.place}位 · ` : ''}
                      {record}
                    </small>
                    {!own && league && (
                      <small className="online-trade-partner-wants" aria-label="欲しい持ち場">
                        <WantChips
                          wants={weak ? weak[r.team] || [] : null}
                          loading={`読んでいます（${loadedTeams}/${league.total}）`}
                          limit={2}
                        />
                      </small>
                    )}
                  </span>
                </>
              );
              if (own || !partners.includes(r.team))
                return (
                  <div key={r.team} className="online-trade-partner is-own" data-team={r.team} title={teamLabel(r.team)}>
                    {body}
                  </div>
                );
              return (
                <button
                  key={r.team}
                  type="button"
                  className={`online-trade-partner ${human ? 'is-human' : 'is-cpu'}`}
                  data-team={r.team}
                  aria-label={`${teamLabel(r.team)}${human ? '' : '（CPU）'}`}
                  aria-pressed={value === r.team}
                  title={teamLabel(r.team)}
                  disabled={disabled}
                  onClick={() => onChange(r.team)}
                >
                  {body}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

/** 交換で名簿が成り立たなくなるか（どちらかの球団）。⚠ サーバーと同じ判定 */
function dealProblems(myRoster, theirRoster, giveIds, getIds) {
  if (!theirRoster) return [];
  const after = rostersAfterTrade(myRoster, theirRoster, giveIds, getIds);
  return [...rosterShortfall(after.from), ...rosterShortfall(after.to)];
}

/**
 * 交換案の欄（狭い）。選んだ選手を1行ずつ、主な能力と値段の段で。
 * `detail` のときは名前を押すと能力と成績を開く（スマホの返事。表が無いので、ここで確かめる）
 */
function DealList({ side, players, onRemove, busy, detail = false, emptyText }) {
  return (
    <div className={`online-trade-deal-side is-${side}`}>
      <h4>
        {SIDE_TEXT[side]}
        <small>{players.length}人</small>
      </h4>
      {players.length ? (
        <ul>
          {players.map((player) => {
            const k = KINDS[kindOf(player)];
            return (
              <li key={player.id}>
                <span className="online-trade-deal-name">
                  {detail ? (
                    <PlayerStatsButton player={player} panel="abilities" />
                  ) : (
                    <b>{player.name}</b>
                  )}
                  <small>
                    {POS[player.position]}·{player.age}歳
                  </small>
                </span>
                <span className="online-trade-deal-values">
                  <span title="値段（CPU球団の見立て）">
                    値<ValueTier player={player} />
                  </span>
                  {k.brief.map((key) => {
                    const a = k.abilities.find((x) => x.key === key);
                    return (
                      <span key={key} title={a.title}>
                        {a.label}
                        <AbilityValue value={a.get(player)} isVel={a.isVel} isSta={a.isSta} placeholder="—" />
                      </span>
                    );
                  })}
                </span>
                {onRemove && (
                  <button
                    type="button"
                    className="online-trade-remove"
                    aria-label={`${player.name}を外す`}
                    disabled={busy}
                    onClick={() => onRemove(side, player.id)}
                  >
                    外す
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="online-muted">
          {emptyText ||
            (side === 'give' ? '自球団の行を押して選びます' : '相手の行を押して選びます')}
        </p>
      )}
    </div>
  );
}

/**
 * 提案を作る／逆提案を作る。左に守備位置ごとの表（自球団と相手）、右に交換案。
 * `give` は自球団が出す選手、`get` は相手からもらう選手（いつも**自分から見た**向き）。
 */
function TradeComposer({
  view,
  partners,
  humans,
  league = null,
  lockedPartner = null,
  initialPartner = null,
  initialGive = [],
  initialGet = [],
  initialGroup = null,
  submitLabel,
  confirmLabel,
  busy,
  onSubmit,
  onCancel,
}) {
  const [chosen, setChosen] = useState(
    lockedPartner || initialPartner || partners[0] || '',
  );
  const tierOf = useContext(TierContext);
  // 確認の欄を開いているか・直前の結果（`TradeResult`）
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState(null);
  // ⚠ 相手の一覧は参加者の出入りで変わる。選んでいた相手が居なくなったら先頭へ
  const partner =
    lockedPartner || (partners.includes(chosen) ? chosen : partners[0] || '');
  const [give, setGive] = useState(initialGive);
  const [get, setGet] = useState(initialGet);
  // 相手へのひとこと（人の球団だけ。CPU球団は読まないので出さない）
  const [note, setNote] = useState('');
  const [group, setGroup] = useState(() => {
    if (initialGroup) return initialGroup;
    const first = initialGive
      .map((id) => (view.roster || []).find((p) => p.id === id))
      .find(Boolean);
    return first ? rosterGroup(first.position) : 'pitcher';
  });
  const theirs = usePartnerRoster(view, partner);
  const myRoster = view.roster || [];
  const theirRoster = theirs.roster;
  // ⚠ 名簿から居なくなった選手（別のトレードで移った）は選択から外して数える
  const giveIds = give.filter((id) => myRoster.some((p) => p.id === id));
  const getIds = theirRoster
    ? get.filter((id) => theirRoster.some((p) => p.id === id))
    : get;
  const givePlayers = giveIds.map((id) => myRoster.find((p) => p.id === id));
  const getPlayers = theirRoster
    ? getIds.map((id) => theirRoster.find((p) => p.id === id))
    : [];
  const toggle = (side, id) => {
    const [list, setList] = side === 'give' ? [give, setGive] : [get, setGet];
    setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
    // 中身を変えたら確認をやり直す（確かめた内容と送る内容を食い違わせない）
    setConfirming(false);
    setResult(null);
  };
  // ⚠ 逆提案（相手が決まっている）は参加者どうし。CPU球団は逆提案を受けない
  const cpu = !lockedPartner && !humans?.has(partner);
  const send = async () => {
    const outcome = await onSubmit(partner, giveIds, getIds, {
      give: givePlayers,
      get: getPlayers,
      note: cpu ? '' : note.trim(),
      reset: () => {
        setGive([]);
        setGet([]);
        setNote('');
      },
    });
    setConfirming(false);
    setResult(outcome || null);
  };
  const problems = dealProblems(myRoster, theirRoster, giveIds, getIds);
  const empty = giveIds.length + getIds.length === 0;
  // 相手以外の球団の名簿（弱い持ち場の順位。自球団も入れる。`ThoughtsPanel` と同じ）
  const others = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(league?.teams || {})
          .filter(([name]) => name !== partner)
          .map(([name, data]) => [name, data.roster || []]),
      ),
    [league?.teams, partner],
  );
  // ⚠ 弱い持ち場の順位は**全球団が読めてから**出す。読めた球団だけで比べると、開いた直後に
  //    「弱い遊撃（3位/3）」が出て、読み終わると消える
  //    読めなかった球団は待たない（`useLeagueWeak` と同じ）
  const othersReady =
    Object.keys(others).length + (league?.failed || 0) >= Math.max(0, (league?.total ?? 0) - 1);
  const rule = cpu ? cpuTradeRule(theirs.info) : null;
  const outlook = cpu
    ? cpuOutlook({
        rule,
        give: givePlayers,
        get: getPlayers,
        valueOf: tierOf.valueOf || (() => undefined),
        roster: theirRoster,
        myRoster: view.roster,
      })
    : null;
  const inGroup = (players) =>
    players.filter((p) => rosterGroup(p.position) === group).sort(byOverall);
  const kind = group === 'pitcher' ? 'pitcher' : 'fielder';
  const pickedIn = (id) =>
    [...givePlayers, ...getPlayers].filter((p) => rosterGroup(p.position) === id)
      .length;
  return (
    <div className="online-trade-composer">
      {!lockedPartner && (
        <PartnerPicker
          view={view}
          partners={partners}
          humans={humans}
          league={league}
          value={partner}
          disabled={busy}
          onChange={(name) => {
            setChosen(name);
            setGet([]);
            setConfirming(false);
          }}
        />
      )}
      <div className="online-trade-work">
        <div className="online-trade-board">
          <Choice
            label="守備位置"
            options={Object.fromEntries(
              GROUPS.map((g) => [
                g.id,
                pickedIn(g.id) ? `${g.label}（${pickedIn(g.id)}人選択）` : g.label,
              ]),
            )}
            value={group}
            onChange={setGroup}
          />
          <div className="online-lineup-scroll">
            <TradeTable
              kind={kind}
              busy={busy}
              onToggle={toggle}
              sections={[
                {
                  key: 'mine',
                  side: 'give',
                  label: '自球団の選手',
                  title: `${teamLabel(view.teamName)}（自球団）`,
                  team: view.teamName,
                  note: '押すと「出す」に入ります。能力の高い順',
                  players: inGroup(myRoster),
                  picked: giveIds,
                  lineup: view.lineup,
                },
                {
                  key: 'theirs',
                  side: 'get',
                  label: '相手の選手',
                  title: teamLabel(partner),
                  team: partner,
                  note: '押すと「もらう」に入ります。能力の高い順',
                  players: theirRoster ? inGroup(theirRoster) : [],
                  picked: getIds,
                  empty: theirs.error
                    ? `名簿を読めませんでした（${theirs.error}）`
                    : theirRoster
                      ? undefined
                      : '名簿を読んでいます…',
                },
              ]}
            />
          </div>
        </div>
        <aside className="online-trade-deal" aria-label="交換案">
          <h3>交換案</h3>
          <DealList side="give" players={givePlayers} onRemove={toggle} busy={busy} />
          <DealList side="get" players={getPlayers} onRemove={toggle} busy={busy} />
          <MeritPanel
            partner={partner}
            theirRoster={theirRoster}
            give={givePlayers}
            getIds={getIds}
            others={othersReady ? others : NO_OTHERS}
            outlook={outlook}
          />
          <Impact
            view={view}
            partner={partner}
            theirRoster={theirRoster}
            giveIds={giveIds}
            getIds={getIds}
          />
          {/* ⚠ CPU球団だけ（参加者の球団は人が決める）。逆提案を作るときも出さない */}
          {cpu && (
            <ThoughtsPanel partner={partner} theirRoster={theirRoster} league={league} />
          )}
          {cpu && (
            <OddsMeter
              rule={rule}
              give={givePlayers}
              get={getPlayers}
              valueOf={tierOf.valueOf || (() => undefined)}
              roster={theirRoster}
              myRoster={view.roster}
            />
          )}
          {/* ⚠ 人の球団だけ。CPU球団はひとことを読まない（サーバーも捨てる） */}
          {!cpu && (
            <label className="online-trade-note">
              <span>相手へのひとこと（なくても送れます）</span>
              <textarea
                rows={2}
                maxLength={TRADE_NOTE_MAX}
                value={note}
                disabled={busy}
                placeholder="例: 捕手が足りなくて困っています"
                onChange={(e) => setNote(e.target.value)}
              />
              <small className="online-muted">
                {note.length}/{TRADE_NOTE_MAX}字
              </small>
            </label>
          )}
          {confirming && !(!partner || empty || problems.length > 0 || !theirRoster) ? (
            <DealConfirm
              give={givePlayers}
              get={getPlayers}
              note={
                cpu
                  ? 'CPU球団はその場で答えます。受けた場合はすぐに選手が入れ替わり、取り消せません。'
                  : '相手が受けた時点で選手が入れ替わり、取り消せません（返事が来るまでは取り下げられます）。'
              }
              confirmLabel={confirmLabel}
              busy={busy}
              onConfirm={send}
              onBack={() => setConfirming(false)}
            />
          ) : (
            <div className="online-actions">
              <button
                className="online-primary"
                disabled={busy || !partner || empty || problems.length > 0 || !theirRoster}
                onClick={() => {
                  setResult(null);
                  setConfirming(true);
                }}
              >
                {submitLabel}
              </button>
              {onCancel && (
                <button type="button" disabled={busy} onClick={onCancel}>
                  やめる
                </button>
              )}
            </div>
          )}
          <TradeResult result={result} />
          {problems.length > 0 && (
            <p className="online-muted">
              交換のあとどちらかの名簿が成り立たないため、提案できません。
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}

/** 提案の中身（id と名前）を、名簿の選手（能力・成績つき）に引き当てる */
function dealPlayers(view, theirRoster, giveEntries, getEntries) {
  const found = (entries, roster) =>
    entries.map((e) => roster?.find((p) => p.id === e.id)).filter(Boolean);
  return {
    give: found(giveEntries, view.roster || []),
    get: found(getEntries, theirRoster),
    // ⚠ 居ない選手（別のトレードで移った）は**消さずに出す**。黙って減ると
    //    「出したはずの選手が提案から消えた」ように見える
    gone: [...giveEntries, ...getEntries].filter((e) => e.gone),
  };
}

/** 別のトレードで移った選手の知らせ（PC・スマホ） */
function GoneNote({ gone }) {
  if (!gone.length) return null;
  return (
    <p role="alert">
      {gone.map((e) => e.name).join('・')}
      は別のトレードで移っています。受けても成立しません。
    </p>
  );
}

/**
 * スマホの返事で見せる提案の中身。PCの表（10列ほど）は幅に入らないので、
 * 交換案の欄と同じ形（`DealList`）で出す・もらう選手を縦に並べ、交換のあとの名簿を添える
 */
function MobileDeal({ view, partner, theirRoster, theirError, giveEntries, getEntries }) {
  const { give, get, gone } = dealPlayers(view, theirRoster, giveEntries, getEntries);
  return (
    <>
      <div className="online-trade-deal online-trade-mobile-deal">
        <DealList side="give" players={give} detail emptyText="出す選手はいません" />
        {theirRoster ? (
          <DealList side="get" players={get} detail emptyText="もらう選手はいません" />
        ) : (
          <p className="online-muted">
            {theirError ? `相手の名簿を読めませんでした（${theirError}）` : '相手の名簿を読んでいます…'}
          </p>
        )}
      </div>
      <GoneNote gone={gone} />
      <MeritPanel
        partner={partner}
        theirRoster={theirRoster}
        give={give}
        getIds={get.map((p) => p.id)}
        others={NO_OTHERS}
      />
      <Impact
        view={view}
        partner={partner}
        theirRoster={theirRoster}
        giveIds={give.map((p) => p.id)}
        getIds={get.map((p) => p.id)}
      />
    </>
  );
}

/** 届いた提案・出した提案の中身。出す選手ともらう選手を同じ列の表で */
function TradeCompare({ view, partner, theirRoster, theirError, giveEntries, getEntries }) {
  const { give, get, gone } = dealPlayers(view, theirRoster, giveEntries, getEntries);
  const kinds = ['pitcher', 'fielder'].filter((kind) =>
    [...give, ...get].some((p) => kindOf(p) === kind),
  );
  return (
    <>
      {!theirRoster && (
        <p className="online-muted">
          {theirError ? `相手の名簿を読めませんでした（${theirError}）` : '相手の名簿を読んでいます…'}
        </p>
      )}
      {theirRoster && (
        <div className="online-lineup-scroll">
          {kinds.map((kind) => (
            <TradeTable
              key={kind}
              kind={kind}
              // ⚠ 空の側は出さない（「投手はもらいません」の行が並ぶと読みにくい）
              sections={[
                {
                  key: 'give',
                  side: 'give',
                  label: '出す選手',
                  title: `出す（${teamLabel(view.teamName)}）`,
                  team: view.teamName,
                  players: give.filter((p) => kindOf(p) === kind),
                  lineup: view.lineup,
                },
                {
                  key: 'get',
                  side: 'get',
                  label: 'もらう選手',
                  title: `もらう（${teamLabel(partner)}）`,
                  team: partner,
                  players: get.filter((p) => kindOf(p) === kind),
                },
              ].filter((section) => section.players.length)}
            />
          ))}
        </div>
      )}
      <GoneNote gone={gone} />
      <MeritPanel
        partner={partner}
        theirRoster={theirRoster}
        give={give}
        getIds={get.map((p) => p.id)}
        others={NO_OTHERS}
      />
      <Impact
        view={view}
        partner={partner}
        theirRoster={theirRoster}
        giveIds={give.map((p) => p.id)}
        getIds={get.map((p) => p.id)}
      />
    </>
  );
}

function TradeCard({ view, trade, busy, run, command, onResult, mobile = false }) {
  const [countering, setCountering] = useState(false);
  // 「この内容で成立させる」の確認を開いているか
  const [accepting, setAccepting] = useState(false);
  // 「断る」の確認を開いているか（スマホだけ。下の注）
  const [rejecting, setRejecting] = useState(false);
  const partner = trade.mine ? trade.toTeam : trade.fromTeam;
  // ⚠ **自分から見た向きに直すこと**。`trade.offer` はいつも「提案した側
  //    （`fromTeam`）が出す選手」なので、提案を受けた側から見ると相手の選手
  const giveEntries = trade.mine ? trade.offer : trade.want;
  const getEntries = trade.mine ? trade.want : trade.offer;
  const theirs = usePartnerRoster(view, partner);
  // 返事を送り、結果の文をページの上に出す（成立・断ると、このカードは消える）
  // ⚠ **スマホは共通の帯（トースト）を出さない**。結果は「トレードの返事」の枠の文
  //    （`TradeResult`）に出していて、帯がそのすぐ上に浮いて同じ文が2つ重なっていた。
  //    枠の文は次の操作まで残るので、すぐ消える帯の方をやめる。PCは帯が右下・文がページの
  //    上と離れていて、下の方のカードで返事をしたときは帯でしか見えないので残す
  const respond = async (action, payload, players = {}) => {
    let text = '';
    const outcome = await run(async () => {
      text = await command(
        'tradeRespond',
        { tradeId: trade.id, action, ...payload },
        {
          message: () =>
            respondResultText({
              action,
              trade,
              partner,
              give: players.give || [],
              get: players.get || [],
            }),
          toast: !mobile,
        },
      );
    });
    setAccepting(false);
    setRejecting(false);
    onResult?.(outcome.ok ? { ok: true, text } : { ok: false, text: outcome.error });
    return outcome;
  };
  const stale = [...trade.offer, ...trade.want].some((p) => p.gone);
  const problems = dealProblems(
    view.roster || [],
    theirs.roster,
    giveEntries.filter((e) => !e.gone).map((e) => e.id),
    getEntries.filter((e) => !e.gone).map((e) => e.id),
  );
  return (
    <section className="online-card online-trade-card" data-trade={trade.id}>
      <div className="online-card-heading">
        <h3>
          {/* ⚠ 逆提案が返ってきたら**そう書く**。「へ提案中」のままだと、
              自分の返事待ちなのに相手を待っているように読める */}
          {trade.mine
            ? trade.countered
              ? `${teamLabel(trade.toTeam)} からの逆提案`
              : `${teamLabel(trade.toTeam)} へ提案中`
            : `${teamLabel(trade.fromTeam)} からの提案`}
        </h3>
        <small className={trade.myTurn ? 'online-own-text' : 'online-muted'}>
          {trade.myTurn ? 'あなたの返事待ち' : '相手の返事待ち'}
          {trade.countered && '（逆提案あり）'}
          {/* CPU球団からの提案は期限つき（過ぎると取り下げ）。逆提案にはその場で答える */}
          {trade.fromCpu &&
            `（CPU球団からの提案${trade.expires ? `・${trade.expires.month}月${trade.expires.day}日まで` : ''}）`}
        </small>
      </div>
      <TradeNotes trade={trade} />
      {!countering &&
        (mobile ? (
          <MobileDeal
            view={view}
            partner={partner}
            theirRoster={theirs.roster}
            theirError={theirs.error}
            giveEntries={giveEntries}
            getEntries={getEntries}
          />
        ) : (
          <TradeCompare
            view={view}
            partner={partner}
            theirRoster={theirs.roster}
            theirError={theirs.error}
            giveEntries={giveEntries}
            getEntries={getEntries}
          />
        ))}
      {trade.myTurn && !countering && accepting && !(stale || problems.length > 0) && (
        <DealConfirm
          give={giveEntries}
          get={getEntries}
          note="成立させると、すぐに選手が入れ替わります。取り消せません。"
          confirmLabel="成立させる"
          busy={busy}
          onConfirm={() =>
            respond('accept', {}, { give: giveEntries, get: getEntries })
          }
          onBack={() => setAccepting(false)}
        />
      )}
      {/* ⚠ **スマホでは「断る」にも確認を挟む**（アプリと同じ）。指の届く所に「成立させる」と
          並んでいて押し違えやすく、断った提案は消えて戻せない。PCはそのまま（表の下で押し違えにくい） */}
      {mobile && rejecting && (
        <div className="online-trade-confirm" role="group" aria-label="断る前の確認">
          <p className="online-trade-confirm-head">提案を断りますか？</p>
          <p>この提案は消えます。</p>
          <div className="online-actions">
            <button disabled={busy} onClick={() => respond('reject')}>
              断る
            </button>
            <button type="button" disabled={busy} onClick={() => setRejecting(false)}>
              戻る
            </button>
          </div>
        </div>
      )}
      {trade.myTurn && !countering && !rejecting && !(accepting && !(stale || problems.length > 0)) && (
        <div className="online-actions">
          <button
            className="online-primary"
            disabled={busy || stale || problems.length > 0}
            onClick={() => setAccepting(true)}
          >
            この内容で成立させる
          </button>
          {/* ⚠ 逆提案は1回だけ。2回目の返事では出さない。
              スマホWebは受ける・断るだけ（逆提案の表は幅に入らない。PCかアプリで） */}
          {trade.canCounter && !mobile && (
            <button disabled={busy} onClick={() => setCountering(true)}>
              逆提案する
            </button>
          )}
          <button
            disabled={busy}
            onClick={() => (mobile ? setRejecting(true) : respond('reject'))}
          >
            断る
          </button>
        </div>
      )}
      {trade.myTurn && countering && (
        <>
          <p className="online-muted">
            中身を作り替えて返します。
            <strong>逆提案はこの1回だけ</strong>
            で、相手が受けなければこの提案は消えます。
          </p>
          <TradeComposer
            view={view}
            partners={[partner]}
            lockedPartner={partner}
            initialGive={giveEntries.filter((e) => !e.gone).map((e) => e.id)}
            initialGet={getEntries.filter((e) => !e.gone).map((e) => e.id)}
            submitLabel="この内容で返す"
            confirmLabel="逆提案を送る"
            busy={busy}
            onCancel={() => setCountering(false)}
            onSubmit={async (_, give, get, extra) => {
              const outcome = await respond('counter', {
                // ⚠ `offer` はいつも**提案した側**が出す選手。向きを変えない
                offer: trade.mine ? give : get,
                want: trade.mine ? get : give,
                ...(extra?.note ? { note: extra.note } : {}),
              });
              if (outcome.ok) setCountering(false);
              // 結果（失敗の理由も）はページの上（`onResult`）に出している
              return null;
            }}
          />
        </>
      )}
      {!trade.myTurn && (
        <div className="online-actions">
          <button disabled={busy} onClick={() => respond('reject')}>
            {trade.mine ? '取り下げる' : '断る'}
          </button>
        </div>
      )}
    </section>
  );
}

/** 提案と逆提案に添えたひとこと。誰の言葉かを前に書く */
function TradeNotes({ trade }) {
  if (!trade.note && !trade.replyNote) return null;
  const proposer = trade.mine ? 'あなた' : teamLabel(trade.fromTeam);
  const replier = trade.mine ? teamLabel(trade.toTeam) : 'あなた';
  return (
    <div className="online-trade-notes">
      {trade.note && (
        <blockquote>
          <small>{proposer}のひとこと</small>
          {trade.note}
        </blockquote>
      )}
      {trade.replyNote && (
        <blockquote>
          <small>{replier}のひとこと（逆提案）</small>
          {trade.replyNote}
        </blockquote>
      )}
    </div>
  );
}

/**
 * スマホWebのトレードの返事（届いた提案を受ける・断る。オーナーの判断1・案B ②）。
 * ⚠ 以前はホームに「PCかアプリで返事してください」と出すだけで、スマホWebだけの人は
 *    提案に答えられず、放っておくしかなかった（提案に期限は無く、返事か取り下げまで残る）。
 * ⚠ 返事はPCと同じ部品（`TradeCard`）・同じ命令（`tradeRespond`）・同じ確認（`DealConfirm`）。
 *    新しい提案と逆提案はPCかアプリのまま（選ぶ表が幅に入らない）
 */
export function MobileTradeReplies({ view, busy, run, command }) {
  const waiting = (view.trades || []).filter((t) => t.myTurn);
  // 返事の結果（成立・断るとカードごと消えるので、上に残す。PCと同じ）
  const [answered, setAnswered] = useState(null);
  return (
    <>
      <section className="online-card">
        <h2>トレードの返事</h2>
        <p className="online-muted">
          届いた提案を受けるか断るかを選びます。選手の名前を押すと、能力と今季の成績を見られます。
          新しい提案と逆提案はPCかアプリでできます。
        </p>
        <TradeResult result={answered} />
        {!waiting.length && <p>返事が必要な提案はありません。</p>}
      </section>
      {waiting.map((t) => (
        <TradeCard
          key={t.id}
          view={view}
          trade={t}
          busy={busy}
          run={run}
          command={command}
          onResult={setAnswered}
          mobile
        />
      ))}
    </>
  );
}

/** 候補の表の列（前に足す分）。`PlayerCells` の前に置く */
const CANDIDATE_LEAD = (
  <>
    <th>球団</th>
    <th title="今の自球団の一番手と比べた、その持ち場での力の差（目安）">差</th>
    <th title="名簿から推定した、その球団での立場（主力＝守備位置の一番手・先発ローテ・抑え／控え＝二番手・主な中継ぎ／余り＝それ以外）。CPU球団は、その選手を出すときに値段へ乗せる上乗せも出します">
      立場
    </th>
    <th title="その球団で、一番手がリーグの下から3分の1に入る持ち場（弱い順）。★はこちらの余りの選手が、その球団の一番手を上回る持ち場">
      相手が欲しい持ち場
    </th>
  </>
);
const CANDIDATE_LEAD_COLUMNS = 4;

/**
 * 立場（とCPU球団の出し渋り）。⚠ 出し渋りは**この選手だけが抜けて何も入らないとき**の倍率（`dropOfPlayer`）。
 * CPU は交換の後の名簿で穴を測る（要望 #12 案A）ので、実際の上乗せは出す選手しだいで小さくなる（上限の目安）
 */
function RoleCell({ candidate }) {
  const { role, drop } = candidate;
  return (
    <td className="online-trade-role">
      <b className={`is-${role}`}>{ROLE_LABELS[role]}</b>
      {drop && (
        <small
          className={drop.spare ? 'is-easy' : 'is-hold'}
          title={
            drop.spare
              ? '抜けても球団の持ち場の力がほとんど落ちないので、CPUは値段に上乗せを乗せません'
              : `抜けると穴が空くので、CPUはこの選手の値段に最大${factorText(drop.factor)}を乗せます（同じ持ち場の選手を出すなど、穴を埋める交換なら小さくなります）`
          }
        >
          {drop.spare ? '出しやすい' : `出し渋る ${factorText(drop.factor)}`}
        </small>
      )}
    </td>
  );
}

/** 相手が欲しい持ち場の札。⚠ 全球団を読み終えるまでは「読んでいます」（読めていない球団を混ぜた順位で出さない） */
function WantChips({ wants, loading, limit = 3 }) {
  if (!wants) return <span className="online-muted">{loading}</span>;
  if (!wants.length) return <span className="online-muted">なし</span>;
  return (
    <span className="online-trade-wants">
      {wants.slice(0, limit).map((w) => (
        <span
          key={w.slot.key}
          className={`online-trade-want${w.offer ? ' is-offer' : ''}`}
          title={`${w.slot.label}の一番手は${w.teams}球団中${w.rank}位${w.offer ? '。こちらの余りの選手が、この球団の一番手を上回ります' : ''}`}
        >
          {w.offer && '★'}
          {w.slot.label}
        </span>
      ))}
    </span>
  );
}

/** 絞り込みのボタンの列（1つ選ぶ） */
function FilterRow({ label, options, value, onChange }) {
  return (
    <div className="online-trade-filters" role="group" aria-label={label}>
      <span className="online-trade-filter-label">{label}</span>
      {options.map((f) => (
        <button
          key={f.key || 'all'}
          type="button"
          aria-pressed={value === f.key}
          onClick={() => onChange(f.key)}
        >
          {f.label}
        </button>
      ))}
    </div>
  );
}

/**
 * 補強から探す（PC）。⚠ トレードは「自球団のどこを強くしたいか」から始まる（いしだ 2026-11-13）。
 * 相手球団を先に選ぶ形だと、欲しい選手を探すのに11球団を1つずつ開くしかなかった。
 *   - 欲しい持ち場 … 捕手〜右翼・先発・中継ぎ・抑えのボタン。小さい字で自球団の一番手のリーグ順位
 *   - 候補 … 押した持ち場を他球団の誰が担えるか。立場・相手が欲しい持ち場の列つき。型・立場・年齢・球団で絞れる。
 *     「考える」で下の提案へ
 *   - 余りを出す … 起用していない選手のうち、他球団なら一番手になれる人と、その球団
 * ⚠ **トレード画面の一番上に置く**（要望 #11。以前は届いた提案の下にあり、弱さの表の奥で見つけにくかった）。
 * ⚠ 力は画面の目安（`tradeSearch.js`。アプリと同じ式）。試合の強さはサーバーの演算で決まる。
 *    立場・欲しい持ち場・出し渋りの式は `tradeThoughts.js`（画面では数えない）。
 */
function ReinforcePanel({ view, league, humans, busy, onStart }) {
  const [mode, setMode] = useState(null);
  const [filterKey, setFilterKey] = useState('');
  const [roleKey, setRoleKey] = useState('');
  const [ageKey, setAgeKey] = useState('');
  const [ownerKey, setOwnerKey] = useState('');
  const mine = useMemo(() => view.roster || [], [view.roster]);
  const usage = useMemo(() => teamUsage(view.lineup), [view.lineup]);
  const others = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(league.teams)
          .filter(([name]) => name !== view.teamName)
          .map(([name, data]) => [name, data.roster || []]),
      ),
    [league.teams, view.teamName],
  );
  const loaded = Object.keys(others).length;
  const expected = Math.max(0, league.total - 1);
  // ⚠ 読めなかった球団は待たない。待つと順位が「読んでいます（10/11）」のまま止まった（2026-11-29 監査）
  const pending = loaded + (league.failed || 0) < expected;
  const loading = `読んでいます（${loaded}/${expected}）`;
  const points = useMemo(
    () => reinforcePoints(mine, usage, others),
    [mine, usage, others],
  );
  const pointOf = useMemo(
    () => new Map(points.map((p) => [p.slot.key, p])),
    [points],
  );
  const weak = useLeagueWeak(league);
  const slot = mode && mode !== 'surplus' ? tradeSlot(mode) : null;
  const filters = TRADE_FILTERS.filter(
    (f) => !slot || f.pitcher == null || f.pitcher === slot.pitcher,
  );
  const filter = filters.find((f) => f.key === filterKey) || null;
  const { rows: candidates, total: matched } = useMemo(
    () =>
      slot
        ? searchCandidates(slot.key, mine, usage, others, {
            filter,
            role: roleKey,
            age: ageKey,
            owner: ownerKey,
            humans,
            weak,
          })
        : { rows: [], total: 0 },
    [slot, mine, usage, others, filter, roleKey, ageKey, ownerKey, humans, weak],
  );
  const surplus = useMemo(
    () => (mode === 'surplus' ? surplusPlayers(mine, usage, others) : []),
    [mode, mine, usage, others],
  );
  const kind = slot?.pitcher ? 'pitcher' : 'fielder';
  return (
    <section
      className="online-card online-trade-search"
      aria-label="補強から探す"
    >
      <h2>補強から探す</h2>
      <p className="online-muted">
        欲しい持ち場を押すと、そこを担える他球団の選手が出ます（力は能力と適性から出した目安です）。
        ボタンの小さい字は、自球団の一番手のリーグ順位です（赤いのが下半分）。
        {pending && ` 各球団の名簿を読んでいます（${loaded}/${expected}）。`}
        {league.failed > 0 &&
          ` 読めなかった球団が${league.failed}つあります。順位は読めた球団の中での順位です。`}
      </p>
      <div className="online-trade-slots" role="group" aria-label="欲しい持ち場">
        {TRADE_SLOTS.map((s) => {
          const point = pointOf.get(s.key);
          const low = !pending && point && point.rank > point.teams / 2;
          return (
            <button
              key={s.key}
              type="button"
              data-slot={s.key}
              className={low ? 'is-weak' : undefined}
              aria-pressed={mode === s.key}
              title={
                point?.holder
                  ? `今の一番手: ${point.holder.name}${s.key === 'sp' ? '（ローテの5番手）' : ''}`
                  : '今の一番手: 居ない'
              }
              onClick={() => setMode(mode === s.key ? null : s.key)}
            >
              <b>{s.label}</b>
              <small className="online-trade-rank">
                {pending ? (
                  loading
                ) : (
                  <>
                    {point.teams}球団中<b>{point.rank}</b>位
                  </>
                )}
                {point?.noBackup && <span className="online-trade-nobackup">・控えなし</span>}
              </small>
            </button>
          );
        })}
        <button
          type="button"
          className="online-trade-surplus-button"
          aria-pressed={mode === 'surplus'}
          onClick={() => setMode(mode === 'surplus' ? null : 'surplus')}
        >
          <b>余りを出す</b>
          <small>起用していない選手の行き先</small>
        </button>
      </div>
      {slot && (
        <div
          className="online-trade-candidates"
          aria-label={`${slot.label}の候補`}
        >
          <h3>{slot.label}の候補</h3>
          <FilterRow
            label="型で絞る"
            options={[{ key: '', label: 'すべて' }, ...filters]}
            value={filter?.key || ''}
            onChange={setFilterKey}
          />
          <FilterRow label="立場" options={ROLE_FILTERS} value={roleKey} onChange={setRoleKey} />
          <FilterRow label="年齢" options={AGE_FILTERS} value={ageKey} onChange={setAgeKey} />
          <FilterRow label="球団" options={OWNER_FILTERS} value={ownerKey} onChange={setOwnerKey} />
          <p className="online-muted online-trade-matched" role="status">
            条件に合う候補 <b>{matched}</b>人
            {matched > candidates.length && `（力の高い${candidates.length}人を表示）`}
          </p>
          <div className="online-lineup-scroll">
            <table
              className="online-lineup-table online-trade-table online-trade-candidate-table"
              data-kind={kind}
            >
              <thead>
                <HeaderRow kind={kind} lead={CANDIDATE_LEAD} />
              </thead>
              <tbody>
                {candidates.map((c) => (
                  <tr
                    key={`${c.team}-${c.player.id}`}
                    className="online-lineup-row is-static"
                  >
                    <td className="online-lineup-slot">
                      <button
                        type="button"
                        disabled={busy}
                        aria-label={`${c.player.name}でトレードを考える`}
                        onClick={() =>
                          onStart({
                            partner: c.team,
                            get: [c.player.id],
                            group: rosterGroup(c.player.position),
                          })
                        }
                      >
                        考える
                      </button>
                    </td>
                    <td className="online-trade-team">
                      {teamShort(c.team)}
                      {c.human && <small className="online-trade-human">参加者</small>}
                    </td>
                    <td
                      className={
                        c.diff > 0
                          ? 'online-trade-diff is-up'
                          : 'online-trade-diff is-down'
                      }
                    >
                      {c.diff > 0 ? '+' : ''}
                      {Math.round(c.diff)}
                    </td>
                    <RoleCell candidate={c} />
                    <td className="online-trade-want-cell">
                      <WantChips wants={c.wants} loading={loading} />
                    </td>
                    <PlayerCells player={c.player} kind={kind} team={c.team} />
                  </tr>
                ))}
                {!candidates.length && (
                  <tr>
                    <td
                      colSpan={columnCount(kind) + CANDIDATE_LEAD_COLUMNS}
                      className="online-muted online-trade-empty"
                    >
                      {loaded
                        ? 'この条件の候補は居ません。'
                        : '名簿を読んでいます…'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {mode === 'surplus' && (
        <div className="online-trade-candidates" aria-label="余りを出す">
          <h3>余りを出す</h3>
          <p className="online-muted">
            打順・先発ローテ・抑え・主な中継ぎ（4人）に入っていない選手のうち、他球団ならその持ち場の一番手を上回る人です。
            相手に穴があるところへ出すと、相手にも得があります。球団を押すと、その選手を出す提案を作ります。
          </p>
          <div className="online-lineup-scroll">
            <table className="online-lineup-table online-trade-surplus">
              <thead>
                <tr>
                  <th>選手</th>
                  <th>年齢</th>
                  <th>値段</th>
                  <th>活きる持ち場</th>
                  <th>一番手になれる球団</th>
                </tr>
              </thead>
              <tbody>
                {surplus.map((entry) => (
                  <tr
                    key={entry.player.id}
                    className="online-lineup-row is-static"
                  >
                    <td>
                      <PlayerStatsButton
                        player={entry.player}
                        category={entry.slot.pitcher ? 'pitching' : 'batting'}
                      />
                    </td>
                    <td>{entry.player.age ?? '—'}</td>
                    <td>
                      <ValueTier player={entry.player} />
                    </td>
                    <td>{entry.slot.label}</td>
                    <td className="online-trade-wanted">
                      {entry.wantedBy.map((team) => (
                        <button
                          key={team}
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            onStart({
                              partner: team,
                              give: [entry.player.id],
                              group: rosterGroup(entry.player.position),
                            })
                          }
                        >
                          {teamShort(team)}
                        </button>
                      ))}
                    </td>
                  </tr>
                ))}
                {!surplus.length && (
                  <tr>
                    <td colSpan={5} className="online-muted online-trade-empty">
                      {loaded
                        ? '他球団で一番手になれる控えは居ません。'
                        : '名簿を読んでいます…'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}

export default function TradeScreen({
  view,
  busy,
  run,
  command,
  tradeSeed = null,
  // 受け取った種を使い終えた合図（親が種を消す。⚠ 消さないと、あとでトレードを開くたびに古い相手・選手で作り直された）
  onSeedUsed,
}) {
  // ⚠ **全球団を相手に出す**（CPUも含む）。参加者の球団は「相手の返事待ち」に
  //    なり、CPU球団は押した瞬間に答えが返る。
  // ⚠ **人の球団を先に並べる**。交渉の相手として考えるのはまず人で、
  //    CPU11球団に埋もれると探すことになる
  // ⚠ 名簿が同じ間は同じ Set にする（補強から探すの候補を数え直さないため）
  const humans = useMemo(
    () => new Set((view.members || []).map((m) => m.teamName)),
    [view.members],
  );
  const others = (view.teamNames || []).filter(
    (name) => name !== view.teamName,
  );
  const partners = [
    ...others.filter((name) => humans.has(name)),
    ...others.filter((name) => !humans.has(name)),
  ];
  const trades = view.trades || [];
  const waiting = trades.filter((t) => t.myTurn);
  const sent = trades.filter((t) => !t.myTurn);
  // 届いた提案への返事の結果（成立・断るとカードごと消えるので、ページの上に残す）
  const [answered, setAnswered] = useState(null);
  const league = useLeagueRosters(view);
  const tierOf = useTierOf(league);
  // 補強から探す・選手の詳細から始めた提案（相手・出す・もらう）。⚠ `n` が変わったら
  // 提案の欄を作り直す（途中まで選んでいた中身は捨てる。押したのは新しく考え直す合図）
  const [seed, setSeed] = useState(tradeSeed);
  const composer = useRef(null);
  const start = (next) => {
    setSeed({ n: Date.now(), give: [], get: [], ...next });
    setAnswered(null);
  };
  useEffect(() => {
    if (!tradeSeed) return;
    setSeed(tradeSeed);
    onSeedUsed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tradeSeed]);
  useEffect(() => {
    if (seed)
      composer.current?.scrollIntoView?.({
        behavior: 'smooth',
        block: 'start',
      });
  }, [seed]);
  // リーグ全体のトレード履歴（取引の記録をトレードだけに絞って出す）
  const [history, setHistory] = useState(false);
  const card = (t) => (
    <TradeCard
      key={t.id}
      view={view}
      trade={t}
      busy={busy}
      run={run}
      command={command}
      onResult={setAnswered}
    />
  );
  if (history)
    return (
      <TransactionsPage
        view={view}
        kind="trade"
        back={
          <button type="button" onClick={() => setHistory(false)}>
            トレードに戻る
          </button>
        }
      />
    );
  return (
    <TierContext.Provider value={tierOf}>
      <Page
        title="トレード"
        sub="ほかの球団と選手を交換します。CPU球団はその場で答え、参加者の球団は相手が受けた時点で成立します。CPU球団から提案が届くこともあり、CPU球団どうしでも交換します。"
        actions={
          <button type="button" onClick={() => setHistory(true)}>
            トレード履歴（リーグ全体）
          </button>
        }
      >
        <TradeResult result={answered} />
        {partners.length > 0 && (
          <ReinforcePanel
            view={view}
            league={league}
            humans={humans}
            busy={busy}
            onStart={start}
          />
        )}
        {waiting.length > 0 && (
          <>
            <h2 className="online-trade-heading">返事が必要な提案</h2>
            {waiting.map(card)}
          </>
        )}
        {sent.length > 0 && (
          <>
            <h2 className="online-trade-heading">相手の返事待ち</h2>
            {sent.map(card)}
          </>
        )}
        <section className="online-card" ref={composer}>
          <h2>新しく提案する</h2>
          {partners.length ? (
            <>
              <p className="online-muted">
                表の行を押して、出す選手（自球団）ともらう選手（相手）を選びます。
                右の交換案に、交換のあと両球団の人数と構成がどうなるかが出ます。
                相手が受けるとその場で選手が入れ替わり、逆提案が返ってきたら
                こんどはあなたが受けるか断るかを選びます（逆提案は1回だけ）。
                <strong>CPU球団はその場で答えます</strong>
                （受ける・逆提案・断るのどれか）。
              </p>
              <TradeComposer
                key={seed?.n ?? 0}
                view={view}
                partners={partners}
                humans={humans}
                league={league}
                initialPartner={seed?.partner}
                initialGive={seed?.give || []}
                initialGet={seed?.get || []}
                initialGroup={seed?.group}
                submitLabel="この内容で提案する"
                confirmLabel="提案を送る"
                busy={busy}
                onSubmit={async (to, give, get, players) => {
                  let text = '';
                  const outcome = await run(async () => {
                    text = await command(
                      'tradeOffer',
                      { to, offer: give, want: get, ...(players.note ? { note: players.note } : {}) },
                      {
                        message: (after, before) =>
                          offerResultText({
                            to,
                            give: players.give,
                            get: players.get,
                            before,
                            after,
                          }),
                      },
                    );
                    players.reset();
                  });
                  setAnswered(null);
                  // ⚠ 断られたときは理由（サーバーの文）を交換案の下にも出す。
                  //    上の赤い帯はページの先頭にあり、表を下へ送っていると見えない
                  return outcome.ok
                    ? { ok: true, text }
                    : { ok: false, text: outcome.error };
                }}
              />
            </>
          ) : (
            <p>トレードの相手になる球団がありません。</p>
          )}
        </section>
        <section className="online-card">
          <h2>解雇と獲得</h2>
          <p>
            <strong>解雇</strong>は土曜の「契約更改」、
            <strong>選手の獲得</strong>は土曜の「トライアウト」で行います。
          </p>
        </section>
      </Page>
    </TierContext.Provider>
  );
}
