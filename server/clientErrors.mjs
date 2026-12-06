import { createHash } from 'node:crypto';

// ============================================================
// 参加者の画面で起きたエラー（リーグ管理の「画面のエラー」。`src/online/ClientErrors.jsx`）。
//
// ⚠ 監査 2026-12-04 B5: 参加者の画面でエラーが出ても、こちらには何も届かなかった
//    （本人が言ってくれるまで分からない）。ブラウザ（`src/online/errorReport.js`）と
//    アプリが `?action=clientError` で送り、ここで形を整えて、管理行の1列
//    （`online_control.client_errors`。`202612040001_online_client_errors.sql`）に残す。
// ⚠ **送りすぎ・ためすぎを防ぐ**（壊れた画面が毎秒エラーを出しても、保存先を膨らませない）:
//    - 同じエラー（どこから・文が同じ）は1件にまとめて回数を足す
//    - 残すのは最近の `CLIENT_ERROR_LIMIT` 種類まで（古いものから捨てる）
//    - 1人が1時間に送れるのは `CLIENT_ERROR_PER_HOUR` 回まで（越えたら書かずに捨てる）
//    - 文・場所・呼び出し履歴は長さを切る。URL の `?…`・`#…` は落とす（招待の合言葉や鍵を残さない）
//    ブラウザの側でも1回の表示で送る数を絞っている（`errorReport.js`）。
// ⚠ 本人の確かめは窓口（`server/http.mjs`）で済ませる。リーグの保存一式は読まない
//    （エラーのたびに芯を読むと、それ自体が重くなる）
// ============================================================

/** 残すエラーの種類の上限 */
export const CLIENT_ERROR_LIMIT = 30;
/** 1人が1時間に送れる回数 */
export const CLIENT_ERROR_PER_HOUR = 20;
/** 1件に覚えておく人の数（「だれの画面で」。多すぎる分は数だけ） */
const USERS_PER_ITEM = 5;
const HOUR_MS = 60 * 60 * 1000;

const LIMITS = { message: 300, source: 200, stack: 1500, page: 120, agent: 160, version: 40 };

/** 隠す鍵の名前（URL の外・相対の URL に書かれていても隠す） */
//    名前はアプリとサーバーの書き方（`accessToken=`）も。大文字小文字は見ない（i）
const SECRET_NAMES = 'invite|token|access_?token|refresh_?token|id_?token|provider_?token|jwt|api_?key|key|password|secret';
const SECRET_KEYS = new RegExp(`([?&#;\\s]|^)(${SECRET_NAMES}|code)=[^&\\s#;)'"<>]*`, 'gi');
/**
 * URL の問い合わせ・断片を落とす（`?invite=…` の合言葉や鍵を残さない）。
 * ⚠ 完全な URL は `?` から後を全部落とす。相対の URL（`/api/online?action=…&invite=…`）や文の中に
 *    書かれた鍵は、名前で見つけて値を隠す
 */
/** JSON に書かれた鍵（`"access_token":"…"`）と `Bearer …`（アプリの JSON の読み違いの文に、元の文の抜粋が入る） */
//    名前はアプリとサーバーの書き方（`accessToken`・`refreshToken`）も。文に入れ直した JSON（`\"token\":\"…\"`）も
//    ⚠ 値の終わりの `"` が無くても隠す（送る側が先に300字で切る・アプリの JSON の読み違いの文は途中で切った抜粋。
//       閉じ引用符を要る形にしていて、切れた JWT がそのまま残った。監査24）
//    ⚠ JSON の `"code"` は隠さない（Supabase・PostgREST のエラーコード `"code":"23505"` が読めなくなる。
//       URL の `?code=`（OAuth の合言葉）は上の SECRET_KEYS が隠す）
const SECRET_JSON = new RegExp(`(\\\\?"(?:${SECRET_NAMES})\\\\?"\\s*:\\s*)\\\\?"(?:[^"\\\\]|\\\\[^"])*(?:\\\\?"|\\\\?$)`, 'gi');
/** 名前の無い JWT（`eyJ…`。3つ目の欠けた切れ端も）。名前で見つけられない書き方（`{token: '…'}` など）の守り */
const JWT = /\beyJ[\w-]{6,}\.[\w-]*(?:\.[\w-]*)?/g;
const BEARER = /\b(Bearer\s+)[\w.~+/=-]+/gi;
export const stripQueries = (text) =>
  text
    // 末尾の `:行:列` は残す（配布 HTML に JS を埋め込んでいるので、呼び出し履歴の場所は開いたページの URL になる。
    // `?invite=…` ごと行・列まで落とすと、どこで落ちたか読めない。監査23）
    .replace(/(\b[a-z][a-z0-9+.-]*:\/\/[^\s?#()'"<>]*)[?#][^\s()'"<>]*?((?::\d+){1,2})?(?=[\s()'"<>]|$)/gi, '$1$2')
    .replace(SECRET_KEYS, '$1$2=…')
    .replace(SECRET_JSON, '$1"…"')
    .replace(BEARER, '$1…')
    .replace(JWT, 'eyJ…');

const clip = (value, max) => {
  if (typeof value !== 'string') return '';
  // 制御文字は空白にする（画面の表示を崩さない）
  const text = stripQueries(value.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim());
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};

/**
 * 送られてきた報告を整える。読めないもの・中身の無いものは null。
 * @param {object} body `{ client: 'web'|'app', kind, message, source, stack, page, agent, version }`
 */
export function cleanReport(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const message = clip(body.message, LIMITS.message);
  if (!message) return null;
  return {
    client: body.client === 'app' ? 'app' : 'web',
    // error … 捕まえていない例外、promise … 捕まえていない Promise の失敗、render … 画面の描画、crash … アプリの落ち
    kind: ['error', 'promise', 'render', 'crash'].includes(body.kind) ? body.kind : 'error',
    message,
    source: clip(body.source, LIMITS.source),
    stack: clip(body.stack, LIMITS.stack),
    page: clip(body.page, LIMITS.page),
    agent: clip(body.agent, LIMITS.agent),
    version: clip(body.version, LIMITS.version),
  };
}

/** 同じエラーかどうかの印（どこから・文。呼び出し履歴は版で変わるので入れない） */
//    文をそのまま印にすると保存が倍になるので、短い指紋にする
export const reportKey = (report) =>
  createHash('sha1')
    .update(`${report.client}|${report.kind}|${report.source}|${report.message}`)
    .digest('hex')
    .slice(0, 16);

export const emptyClientErrors = () => ({ total: 0, items: [], rate: {} });

/** 保存してある形を読み直す（壊れていたら空から） */
export function readClientErrorState(stored) {
  const base = emptyClientErrors();
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return base;
  return {
    total: Number.isInteger(stored.total) && stored.total >= 0 ? stored.total : 0,
    since: typeof stored.since === 'string' ? stored.since : undefined,
    items: Array.isArray(stored.items) ? stored.items.filter((item) => item && typeof item.key === 'string') : [],
    rate: stored.rate && typeof stored.rate === 'object' && !Array.isArray(stored.rate) ? stored.rate : {},
  };
}

/**
 * 報告を1件足した次の形。1時間の上限を越えた人の報告は `{ accepted: false }`（書かなくてよい）。
 * @returns {{ accepted: boolean, state: object }}
 */
export function addClientError(stored, report, { userId, now }) {
  const state = readClientErrorState(stored);
  const nowMs = Date.parse(now);
  // 1人あたりの回数（1時間の窓）。古い窓は捨てる
  const rate = {};
  for (const [id, entry] of Object.entries(state.rate)) {
    if (entry && nowMs - Date.parse(entry.from) < HOUR_MS) rate[id] = entry;
  }
  const mine = rate[userId] || { from: now, count: 0 };
  if (mine.count >= CLIENT_ERROR_PER_HOUR) return { accepted: false, state };
  rate[userId] = { from: mine.from, count: mine.count + 1 };
  const key = reportKey(report);
  const items = state.items.filter((item) => item.key !== key);
  const old = state.items.find((item) => item.key === key);
  const users = old?.users?.includes(userId)
    ? old.users
    : [...(old?.users || []), userId].slice(-USERS_PER_ITEM);
  items.unshift({
    key,
    ...report,
    // 文・場所は同じなので、呼び出し履歴・端末は新しい方に置き換える
    count: (old?.count || 0) + 1,
    firstAt: old?.firstAt || now,
    lastAt: now,
    users,
  });
  return {
    accepted: true,
    state: {
      total: state.total + 1,
      since: state.since || now,
      // 新しいものが先頭。上限を越えたら古いものから捨てる
      items: items.slice(0, CLIENT_ERROR_LIMIT),
      rate,
    },
  };
}

/**
 * 管理画面に出す形。だれの画面かは球団名で出す（参加者の一覧から引く。抜けた人は「参加者」）。
 * 1人あたりの回数（`rate`）は出さない。
 */
export function projectClientErrors(stored, members = []) {
  const state = readClientErrorState(stored);
  const nameOf = (userId) => {
    const member = members.find((m) => m.userId === userId);
    return member?.teamName || member?.label || '参加者';
  };
  return {
    total: state.total,
    since: state.since || null,
    items: state.items.map(({ key, users, ...item }) => ({
      ...item,
      id: key,
      teams: (users || []).map(nameOf),
    })),
  };
}
