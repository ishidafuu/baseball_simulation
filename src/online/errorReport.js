import { readAuth } from './authState.js';

// ============================================================
// 画面のエラーをサーバーへ送る（リーグ管理の「画面のエラー」。サーバーは `server/clientErrors.mjs`）。
//
// ⚠ 監査 2026-12-04 B5: 参加者の画面でエラーが出ても、こちらには何も届かなかった。
//    捕まえていない例外（`error`）・捕まえていない Promise の失敗（`unhandledrejection`）・
//    画面の描画の失敗（`onlineMain.jsx` の `OnlineBoundary`）を `?action=clientError` で送る。
// ⚠ **送りすぎない**: 1回の表示で送るのは `MAX_PER_PAGE` 件まで、同じエラーは1回だけ。
//    サーバー側でも1人1時間の上限と、同じエラーのまとめがある。
// ⚠ **送ることがまたエラーにならない**: 失敗しても投げない・知らせない・送り直さない（その1件は捨てる）。
// ⚠ ログインしていないとき（ログイン画面で落ちたなど）は、手元にためて（`MAX_PER_PAGE` 件まで）、
//    ログインした後に送る（サーバーは本人を確かめてから受ける。だれでも書ける窓口にはしない）。
// ⚠ URL の `?…`（招待の合言葉など）は送らない。場所はパスだけ。
// ============================================================

/** 1回の表示で送る数の上限 */
export const MAX_PER_PAGE = 8;
/** ためたものを送り直す間隔 */
const RETRY_MS = 60 * 1000;

/** 送っても役に立たないもの（拡張機能・ブラウザの既知の知らせ・中身の無い他サイトのエラー） */
export function ignoredReport(report) {
  if (/^(chrome|moz|safari(-web)?)-extension:\/\//.test(report.source || '')) return true;
  if (/ResizeObserver loop/.test(report.message)) return true;
  // 他サイトの読み込みのエラーは中身が「Script error.」だけで、どこで何が起きたか読めない
  if (report.message === 'Script error.' && !report.source) return true;
  // 画面を閉じた・時間切れで通信を打ち切っただけ
  if (report.kind === 'promise' && /^(AbortError|TimeoutError)\b/.test(report.message)) return true;
  return false;
}

const text = (value) => {
  if (typeof value === 'string') return value;
  try {
    return value == null ? '' : String(value);
  } catch {
    return '';
  }
};

/** 例外（何が投げられたか分からない）から、文と呼び出し履歴を取り出す */
export function describeThrown(thrown) {
  if (thrown && typeof thrown === 'object') {
    const name = text(thrown.name);
    const message = text(thrown.message);
    return {
      message: name && message ? `${name}: ${message}` : message || name || text(thrown),
      stack: text(thrown.stack),
    };
  }
  return { message: text(thrown), stack: '' };
}

/**
 * 送る係（中身。画面の外でも検査できるように、ブラウザの道具は外から渡す）。
 * @param {{ post: (auth, report) => Promise<boolean>, getAuth: () => object|null,
 *           page?: () => string, agent?: string, client?: string }} options
 *   `post` は送れたら true（401 などで送れなかったら false。そのときは捨てる）
 */
export function createErrorReporter({ post, getAuth, page = () => '', agent = '', client = 'web' }) {
  const seen = new Set();
  const queue = [];
  let sent = 0;
  let flushing = null;
  const flush = async () => {
    if (flushing) return flushing;
    flushing = (async () => {
      while (queue.length && sent < MAX_PER_PAGE) {
        const auth = getAuth();
        // 期限切れの鍵では送らない（画面が鍵を新しくするのを待つ）
        if (!auth || (auth.expiresAt && auth.expiresAt <= Date.now())) return;
        const report = queue.shift();
        sent++;
        try {
          await post(auth, report);
        } catch {
          // 送れなくても何もしない（送り直さない）
        }
      }
    })().finally(() => {
      flushing = null;
    });
    return flushing;
  };
  const capture = (raw) => {
    const report = {
      client,
      kind: raw.kind || 'error',
      message: text(raw.message).slice(0, 300),
      source: text(raw.source).slice(0, 200),
      stack: text(raw.stack).slice(0, 1500),
      page: text(page()).slice(0, 120),
      agent: text(agent).slice(0, 160),
    };
    if (!report.message || ignoredReport(report)) return false;
    const key = `${report.kind}|${report.source}|${report.message}`;
    if (seen.has(key) || seen.size >= MAX_PER_PAGE * 4) return false;
    seen.add(key);
    if (sent + queue.length >= MAX_PER_PAGE) return false;
    queue.push(report);
    // ⚠ 送る係の失敗は捨てる（受けないと、それ自体が unhandledrejection になって毎分出る。監査23）
    flush().catch(() => {});
    return true;
  };
  return { capture, flush, pending: () => queue.length };
}

let installed = null;

/** 画面の描画の失敗（`OnlineBoundary.componentDidCatch`）から呼ぶ */
export function reportRenderError(error, componentStack) {
  if (!installed) return;
  const { message, stack } = describeThrown(error);
  installed.capture({
    kind: 'render',
    message,
    stack: componentStack ? `${stack}\n--- 画面の部品 ---${componentStack}` : stack,
  });
}

/** ブラウザで1回だけ入れる（`onlineMain.jsx`。オンラインの入口だけ） */
export function installErrorReporting(win = globalThis.window) {
  if (installed || !win?.addEventListener) return installed;
  const post = async (auth, report) => {
    const response = await win.fetch('/api/online?action=clientError', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${auth.accessToken}`,
        'X-Online-Session': auth.sessionId,
      },
      body: JSON.stringify(report),
      // 画面を閉じる間際のエラーも届くように
      keepalive: true,
      signal: win.AbortSignal?.timeout ? win.AbortSignal.timeout(15000) : undefined,
    });
    return response.ok;
  };
  installed = createErrorReporter({
    post,
    // ⚠ 保存領域を使えないブラウザ（第三者 Cookie の制限など）は `localStorage` を読むだけで投げる（監査23）
    getAuth: () => {
      try {
        return readAuth(win.localStorage);
      } catch {
        return null;
      }
    },
    page: () => win.location?.pathname || '',
    agent: win.navigator?.userAgent || '',
  });
  win.addEventListener('error', (event) => {
    // 画像などの読み込みの失敗（`event.error` も文も無い）は送らない
    if (!event?.message && !event?.error) return;
    const { message, stack } = describeThrown(event.error ?? event.message);
    const where = event.filename
      ? `${event.filename}:${event.lineno || 0}:${event.colno || 0}`
      : '';
    installed.capture({ kind: 'error', message: event.message || message, source: where, stack });
  });
  win.addEventListener('unhandledrejection', (event) => {
    const { message, stack } = describeThrown(event?.reason);
    installed.capture({ kind: 'promise', message, stack });
  });
  // ログイン前にためたもの・鍵の期限切れで待ったものを、あとで送る
  win.setInterval(() => {
    if (installed.pending()) installed.flush().catch(() => {});
  }, RETRY_MS);
  return installed;
}
