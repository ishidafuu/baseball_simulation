// 試合の一覧・成績で共用する短い表記。表示専用で、保存データや計算には使わない。
import { INDEPENDENT_LEAGUES } from '../corporate/independentLeagueData.js';

const ABBREVIATIONS = new Map(
  Object.values(INDEPENDENT_LEAGUES).flatMap((league) =>
    league.teams.map((team) => [team.name, team.abbreviation]),
  ),
);
// 球団の**表示名**。内部名は記録の選手キーまで貫いているので変えられないが、
// 参加した人が付けた名前は画面に出す。
// ⚠ **表示専用**。保存データ・日程・順位表の照合は内部名のまま行うこと。
// ⚠ モジュールの変数に置いている。画面は一度に1つのリーグしか出さないので足りる。
//    `OnlineApp` がビューを受け取るたびに差し替える。
let LABELS = {};
export function setTeamLabels(map) {
  LABELS = map || {};
}
export const teamLabel = (name) => LABELS[name]?.label || name;
/**
 * 文の中の球団の内部名を表示名に替える（`teamLabel` は名前ちょうどのときだけ）。
 * ⚠ いしだ 2026-11-30「選手の経歴について、チーム名を変更しても旧チーム名のまま表示されます」。
 *    経歴には「新潟ブルズ入団」「新潟ブルズ退団」のように**内部名に語を足した文**で残るもの
 *    （世界を作るときの経歴・一人用の処理が書いたもの）があり、名前ちょうどの引き直しでは替わらなかった。
 *    長い名前から先に替える（ある球団名が別の球団名の一部のときに、短い方で半端に替えない）。
 * ⚠ アプリの `LeagueView.teamLabelText`（Text.kt）と同じ。
 */
export function teamLabelText(text) {
  if (typeof text !== 'string' || !text) return text;
  if (LABELS[text]) return teamLabel(text);
  const names = Object.keys(LABELS)
    .filter((name) => LABELS[name]?.label && LABELS[name].label !== name)
    .sort((a, b) => b.length - a.length);
  if (!names.length) return text;
  // ⚠ 1回で替える（監査 2026-12-02）。1つずつ替えると、替えた後の表示名に別の球団の名前が入っているとき
  //    もう一度替わっていた。長い名前が先に当たるよう、長い順に並べて1本の式にする
  const pattern = new RegExp(names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g');
  return text.replace(pattern, (name) => LABELS[name].label);
}
export const teamShort = (name) =>
  LABELS[name]?.short || ABBREVIATIONS.get(name) || name;
/** 球団の本拠地の土地の名前（球場の景色を決める。今日の一戦の札と同じく `teamLabels` の `city`） */
export const teamCity = (name) => LABELS[name]?.city || teamShort(name);
/**
 * 球団名を「都市」と「愛称」に分ける（折り返す位置を決めるため）。
 * ⚠ 既定の名前は「都市＋愛称」で、略称が都市（`pyramidLeague.js`）。狭い欄で折ると
 *    「姫路シー／ホース」「那覇ハリ／ケーンズ」と愛称の途中で割れていた（再監査 F18）。
 *    名前を付け替えた球団（表示名が内部名と違う）は分け目が分からないので分けない
 */
export function teamNameParts(name) {
  const label = teamLabel(name);
  const short = teamShort(name);
  return label === name &&
    short &&
    short.length < label.length &&
    label.startsWith(short)
    ? [short, label.slice(short.length)]
    : [label];
}

// 自球団から見た勝敗。自球団の試合でなければnull。
export function ownOutcome(game, teamName) {
  if (game.homeScore == null || game.awayScore == null) return null;
  const own =
    game.home === teamName ? 'home' : game.away === teamName ? 'away' : null;
  if (!own) return null;
  const diff =
    own === 'home'
      ? game.homeScore - game.awayScore
      : game.awayScore - game.homeScore;
  return diff > 0
    ? { mark: '勝', tone: 'win' }
    : diff < 0
      ? { mark: '敗', tone: 'loss' }
      : { mark: '分', tone: 'draw' };
}

// 勝・敗・S・Hを区切り付きの1行にする。
export function decisionText(decisions) {
  if (!decisions) return '';
  return [
    decisions.winningPitcher && `勝 ${decisions.winningPitcher.name}`,
    decisions.losingPitcher && `敗 ${decisions.losingPitcher.name}`,
    decisions.savePitcher && `S ${decisions.savePitcher.name}`,
    decisions.holdPitchers?.length &&
      `H ${decisions.holdPitchers.map((p) => p.name).join('・')}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

// 勝率は野球の慣例どおり先頭の0を省く（1.000はそのまま）。打率・守備率も同じ。
// ⚠ サーバー（`server/coachView.mjs`）も使う。画面ごとに同じ式を書き写さない（監査 2026-11-20）
export const formatRate = (value) =>
  Number.isFinite(value) ? value.toFixed(3).replace(/^0\./, '.') : '—';
