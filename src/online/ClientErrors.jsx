import React, { useCallback, useEffect, useState } from 'react';
import { dateTime } from './api.js';

// ============================================================
// リーグ管理: 画面のエラー（管理者だけ）。中身はサーバーの `server/clientErrors.mjs`、
// 送るのはブラウザの `errorReport.js` とアプリ。
//
// ⚠ 監査 2026-12-04 B5: 参加者の画面でエラーが出ても、こちらには何も届かなかった。
//    ここに「何件・どの画面で・だれの画面で・何が起きたか」を出す。管理者はプログラマーではないので、
//    中身は読めなくてよい。**「開発の担当に送る」ための写しのボタン**を付ける。
// ⚠ 自動進行の点検（`TickHealth.jsx`）とは別の欄にする（あちらは定期処理、こちらは参加者の画面）。
// ============================================================

/** 準備の SQL。⚠ `supabase/migrations/202612040001_online_client_errors.sql` と同じにする（`online-client-error-check` が照合） */
export const SQL_CLIENT_ERRORS_SETUP = `alter table public.online_control
  add column if not exists client_errors jsonb;
notify pgrst, 'reload schema';`;

const KIND_LABEL = {
  error: '処理の失敗',
  promise: '通信・待ちの失敗',
  render: '画面の表示の失敗',
  crash: 'アプリが落ちた',
};

/** 開発の担当に送る写し（1件ぶん） */
export function reportText(item) {
  return [
    `【画面のエラー】${KIND_LABEL[item.kind] || item.kind}（${item.client === 'app' ? 'アプリ' : 'ブラウザ'}）`,
    `回数: ${item.count}回（最初 ${dateTime(item.firstAt)} / 最後 ${dateTime(item.lastAt)}、日本時間）`,
    `球団: ${(item.teams || []).join('・') || '不明'}`,
    item.page && `画面: ${item.page}`,
    item.version && `版: ${item.version}`,
    `内容: ${item.message}`,
    item.source && `場所: ${item.source}`,
    item.agent && `端末: ${item.agent}`,
    item.stack && `呼び出し履歴:\n${item.stack}`,
  ]
    .filter(Boolean)
    .join('\n');
}

function CopyButton({ text, label }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await window.navigator.clipboard.writeText(text);
      setCopied(true);
      // 次の1件を写したときに「コピーしました」が残ったままにならないよう、少ししたら戻す
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  return (
    <button type="button" aria-label={label} onClick={copy}>
      {copied ? 'コピーしました' : '開発の担当へ送る文をコピー'}
    </button>
  );
}

/** リーグ管理: 画面のエラー */
export function ClientErrorsAdmin({ adminApi }) {
  const [state, setState] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const load = useCallback(
    async (clear = false) => {
      setLoading(true);
      try {
        setState(await (clear ? adminApi.clearClientErrors() : adminApi.clientErrors()));
        setLoadError('');
      } catch (error) {
        setLoadError(error.message);
      } finally {
        setLoading(false);
        setConfirmClear(false);
      }
    },
    [adminApi],
  );
  useEffect(() => {
    load();
  }, [load]);
  const items = state?.items || [];
  const level = !state ? null : state.unsupported ? 'warn' : items.length ? 'bad' : 'ok';
  return (
    <section className="online-card online-client-errors" aria-label="画面のエラー">
      <h2>画面のエラー</h2>
      {loadError && <p className="online-error">{loadError}</p>}
      {!state && !loadError && <p className="online-muted">読んでいます…</p>}
      {state && (
        <p className={`online-tick-verdict is-${level}`} role="status">
          {state.unsupported ? (
            <>
              <b>記録の準備がまだです</b>
              <span>下の SQL を Supabase の SQL Editor で1回流すと、参加者の画面のエラーが残るようになります。</span>
            </>
          ) : items.length ? (
            <>
              <b>
                {state.total}件のエラーが届いています（{items.length}種類）
              </b>
              <span>
                {state.since ? `${dateTime(state.since)}から。` : ''}
                同じエラーは1件にまとめ、最近の30種類まで残します。下の「開発の担当へ送る文をコピー」で中身を送ってください。
              </span>
            </>
          ) : (
            <>
              <b>エラーは届いていません</b>
              <span>参加者の画面（ブラウザ・アプリ）でエラーが起きると、ここに出ます。</span>
            </>
          )}
        </p>
      )}
      {state?.unsupported && (
        <div className="online-tick-sql">
          <pre aria-label="画面のエラーの準備">{SQL_CLIENT_ERRORS_SETUP}</pre>
        </div>
      )}
      {items.length > 0 && (
        <ul className="online-client-error-list">
          {items.map((item) => (
            <li key={item.id}>
              <div className="online-client-error-head">
                <b>{KIND_LABEL[item.kind] || item.kind}</b>
                <span>{item.client === 'app' ? 'アプリ' : 'ブラウザ'}</span>
                <span>{item.count}回</span>
                <span>最後 {dateTime(item.lastAt)}</span>
                <span>{(item.teams || []).join('・')}</span>
              </div>
              <p className="online-client-error-message">{item.message}</p>
              <details>
                <summary>くわしく</summary>
                <pre>{reportText(item)}</pre>
              </details>
              <CopyButton text={reportText(item)} label={`${item.message}を開発の担当へ送る文をコピー`} />
            </li>
          ))}
        </ul>
      )}
      <div className="online-actions">
        <button type="button" disabled={loading} onClick={() => load()}>
          読み直す
        </button>
        {items.length > 0 &&
          (confirmClear ? (
            <>
              <button type="button" disabled={loading} onClick={() => load(true)}>
                本当に消す
              </button>
              <button type="button" disabled={loading} onClick={() => setConfirmClear(false)}>
                やめる
              </button>
            </>
          ) : (
            <button type="button" disabled={loading} onClick={() => setConfirmClear(true)}>
              直したので消す
            </button>
          ))}
      </div>
    </section>
  );
}
