// ============================================================
// 年の節目の記事（NPBドラフトの結果・その年の総括）。アプリ `FrontPageYear.kt` の写し。
// ⚠ 文を変えるときはアプリと両方を直し、`node mobile/tools/expect-paper.mjs > …/front/paper-expected.json`。
// ⚠ いしだ 2026-12-05「新聞の上の情報、これ新聞に書くべきじゃない？」。アプリのホームで新聞の上に出していた
//    「○年目のNPBドラフト」「○年目のまとめ」の札を、記事にして紙面に載せる。
// ============================================================
import { isYearSummaryTime } from '../shared.js';
import { LINK_GAMES, article, positionNoun } from './local.js';

export const DRAFT_KICKER = 'NPBドラフト';
/** 総括の袖（1面に載せる記事の印。paper.js の FRONT_KINDS） */
export const SUMMARY_KICKER = '昨季の総括';

/** 「2位」「育成3位」。順位の分からない古い行は空 */
const pickRank = (r) => (r.round != null ? `${r.ikusei ? '育成' : ''}${r.round}位` : '');
/** 「福岡 克修（投手・19歳）」 */
const draftWho = (r) => `${r.name}（${positionNoun(r.position)}${r.age != null ? `・${r.age}歳` : ''}）`;
/** 「日本ハムファイターズから2位指名」 */
const draftPick = (r) => `${r.npbTeam}から${pickRank(r)}指名`;

/** アプリ `proDraftOfYear` */
export const proDraftOfYear = (view) => (view.year == null ? [] : view.chronicle.proDrafted.filter((r) => r.year === view.year));

/** アプリ `proDraftArticle` */
export function proDraftArticle(view, national) {
  const rows = proDraftOfYear(view);
  if (!rows.length) return null;
  const team = view.teamName ?? '';
  const me = view.teamShort(team);
  const n = rows.length;
  if (national) {
    const one = rows[0];
    const title = n === 1 ? `${view.teamShort(one.team)}・${one.name}、${one.npbTeam}が${pickRank(one)}指名` : `独立リーグから${n}人 NPBドラフトで指名`;
    const body =
      `10月下旬のNPBドラフトで、このリーグから${n}人が指名を受けた。` +
      rows.map((r) => `${view.teamShort(r.team)}の${draftWho(r)}は${draftPick(r)}。`).join('');
    return article(DRAFT_KICKER, title, body, LINK_GAMES);
  }
  const ours = rows.filter((r) => r.team === team);
  const others = rows.filter((r) => r.team !== team);
  if (!ours.length) {
    const body = rows.map((r) => `${view.teamShort(r.team)}の${draftWho(r)}が${draftPick(r)}を受けた。`).join('') + `${me}からの指名はなかった。`;
    return article(DRAFT_KICKER, `NPBドラフト リーグから${n}人`, body, LINK_GAMES);
  }
  const o = ours[0];
  const title = ours.length === 1 ? `${o.name}、${o.npbTeam}が${pickRank(o)}指名` : `${me}から${ours.length}人がプロへ`;
  const body =
    ours.map((r) => `${draftWho(r)}は${draftPick(r)}。` + (r.reason && r.reason.trim() ? `「${r.reason}」を買われた。` : '')).join('') +
    (others.length ? `ほかに${others.map((r) => `${view.teamShort(r.team)}の${r.name}`).join('、')}も指名を受け、リーグからは計${n}人がNPBへ。` : '') +
    // アプリ `proDraftReward`（サーバー proDraft.mjs の TEAMMATE_DISCIPLINE=5・TEAMMATE_EXPERIENCE_GAMES=30。1人ごとに効く）
    `プロ入りに触れて、${me}の残った選手はプロ意識+${5 * ours.length}（100まで）・経験+${30 * ours.length}試合分。`;
  return article(DRAFT_KICKER, title, body, LINK_GAMES);
}

/** アプリ `yearSummaryArticle`（地元紙だけ。年度更新から開幕した月まで、手続きの最中は出さない） */
export function yearSummaryArticle(view, me) {
  const s = view.yearSummary;
  if (!s) return null;
  if (view.phase != null || !isYearSummaryTime(s.year, view.year, view.currentDate)) return null;
  const place = s.rank != null ? `${s.league ?? ''}${s.rank}位` : null;
  const title = place != null ? `${me}の${s.year}年目は${place}` : `${me}、${s.year}年目を振り返る`;
  const record = s.record ? `（${s.record.wins}勝${s.record.losses}敗${s.record.draws > 0 ? `${s.record.draws}分` : ''}）` : '';
  const names = (xs) =>
    xs
      .slice(0, 4)
      .map((x) => x.name)
      .join('・') + (xs.length > 4 ? 'ら' : '');
  const moves =
    !s.joined.length && !s.left.length
      ? '入退団は無かった。'
      : `入団${s.joined.length}人` +
        (s.joined.length ? `（${names(s.joined)}）` : '') +
        `、退団${s.left.length}人` +
        (s.left.length ? `（${names(s.left)}）` : '') +
        '。';
  const body =
    (place != null ? `${s.year}年目は${place}${record}で終えた。` : '') +
    moves +
    (s.topics.length ? `主な出来事は、${s.topics.slice(0, 4).join('、')}。` : '');
  return article(SUMMARY_KICKER, title, body, LINK_GAMES);
}
