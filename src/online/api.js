export const AUTH_KEY = 'baseball-online-auth-v1';
export const POS = {
  pitcher: '投',
  catcher: '捕',
  first: '一',
  second: '二',
  third: '三',
  short: '遊',
  left: '左',
  center: '中',
  right: '右',
};
/**
 * 守備位置の正式名。⚠ **短縮（`POS`）と同じ場所に置くこと**。別々の場所に
 *    置くと、片方だけ直して画面ごとに呼び方が変わる。
 */
export const POS_FULL = {
  pitcher: '投手',
  catcher: '捕手',
  first: '一塁',
  second: '二塁',
  third: '三塁',
  short: '遊撃',
  left: '左翼',
  center: '中堅',
  right: '右翼',
};
/**
 * 守備位置の色（スタメン設定などの守備位置の札。先方要望 2026-11-23「パワプロリスペクトで
 * 投手→赤・捕手→青・内野→黄・外野→緑」）。色は online.css の `.is-pos-*`。
 * ⚠ アプリは FielderRow.kt の `positionColor`（同じ4区分・同じ色の並び）
 * `posTone`: 札（塗り）に付けるクラス、`posInk`: 字だけ色を付けるとき（ほかに守れる位置の小さな字）
 */
const POS_TONES = {
  pitcher: 'pitcher',
  catcher: 'catcher',
  first: 'infield',
  second: 'infield',
  third: 'infield',
  short: 'infield',
  left: 'outfield',
  center: 'outfield',
  right: 'outfield',
};
export const posTone = (position) =>
  POS_TONES[position] ? `has-pos is-pos-${POS_TONES[position]}` : '';
export const posInk = (position) =>
  POS_TONES[position] ? `pos-ink is-pos-${POS_TONES[position]}` : '';
export const STATUS = {
  running: '進行中',
  waiting: '決定待ち',
  paused: '一時停止',
  error: '要確認・停止中',
};
export const dateTime = (value) =>
  value
    ? new Date(value).toLocaleString('ja-JP', {
        timeZone: 'Asia/Tokyo',
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '停止中';
/**
 * 「次の進行」に出す文言。
 *
 * ⚠ **時刻が無い理由まで書くこと**。手続き中は進行の時刻を持たない（決定で
 *    動くため）ので、以前は停止と手続き待ちのどちらも「停止中」と出ていた。
 *    止まっているのか自分の決定を待っているのか読めず、「再開はどこ？」と
 *    探すことになった（実際に聞かれた）。
 */
export const nextAdvanceText = (view) =>
  view?.nextAdvanceAt
    ? dateTime(view.nextAdvanceAt)
    : view?.phase
      ? '手続きの決定待ち'
      : '停止中';

// ひらがな・カタカナ・漢字を含むか（サーバーの断りの文か、配信の仕組みの英語の文かを分ける）
const JAPANESE_TEXT = /[\u3040-\u30ff\u4e00-\u9fff]/;

// ⚠ ビューと命令の返事は軽い形で受け取る（`lite=1`。通算成績ランキングなどは開いたときに取りに行く。
//    `src/online/viewParts.js`・`useRead.js` の `useViewPart`）
const LITE_ACTIONS = new Set(['view', 'command']);

export async function api(action, auth, body, query = {}) {
  let response;
  try {
    response = await fetch(
      `/api/online?${new window.URLSearchParams({ action, ...query, ...(LITE_ACTIONS.has(action) ? { lite: '1' } : {}) })}`,
      {
        method: body ? 'POST' : 'GET',
        headers: {
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...(auth
            ? {
                Authorization: `Bearer ${auth.accessToken}`,
                'X-Online-Session': auth.sessionId,
              }
            : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: window.AbortSignal.timeout(290000),
      },
    );
  } catch {
    throw new Error(
      '通信結果を確認できません。再読込して最新の状態を確認してください',
    );
  }
  let result;
  try {
    result = await response.json();
    if (!result || typeof result !== 'object' || Array.isArray(result))
      throw new Error();
  } catch {
    throw new Error(
      'サーバーの応答を確認できません。再読み込みして状態を確認してください',
    );
  }
  if (!response.ok) {
    // ⚠ **画面に出すのは日本語の文だけ**。このサーバーの断りはいつも日本語だが、
    //    手前の配信の仕組みが止まっているときなどは「Service Unavailable」のような
    //    英語の文が JSON で返り、赤い帯にそのまま出ていた
    const error = new Error(
      typeof result.error === 'string' && JAPANESE_TEXT.test(result.error)
        ? result.error
        : response.status >= 500
          ? 'サーバーに一時的につながりません。少し待ってから、もう一度お試しください'
          : 'サーバー処理に失敗しました。最新状態を確認してください',
    );
    error.code = result.code;
    throw error;
  }
  return result;
}
