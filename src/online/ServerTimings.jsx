import React from 'react';
import { dateTime } from './api.js';
import {
  SERVER_TIME_LIMIT_SECONDS,
  TIMING_PHASES,
  seconds,
  summarizeTimings,
  timingVerdict,
  timingWhat,
} from './serverTimings.js';

// ============================================================
// リーグ管理「自動進行の点検」の中の「処理の時間」（管理者だけ）。
// 記録はサーバーの `tickStatus` の `timings`（`server/storage/timings.mjs`）、まとめは `serverTimings.js`。
// ⚠ 監査 2026-12-04（B4）: 毎日の自動進行が上限（300秒）に近づいても気づけなかった。
// ============================================================

/** 1回ぶんの内訳（0秒の段は出さない） */
const breakdown = (entry) =>
  TIMING_PHASES.filter(([key]) => Number.isFinite(entry?.[`${key}Ms`]) && entry[`${key}Ms`] > 0)
    .map(([key, label]) => `${label} ${seconds(entry[`${key}Ms`])}`)
    .join('・');

function Summary({ label, kind, summary }) {
  if (!summary)
    return (
      <>
        <dt>{label}</dt>
        <dd className="online-muted">まだ記録がありません</dd>
      </>
    );
  const { slowest } = summary;
  return (
    <>
      <dt>{label}</dt>
      <dd>
        直近{summary.count}回で 平均 <b>{seconds(summary.avgMs)}</b>・最長 <b>{seconds(summary.maxMs)}</b>
        <span className="online-muted">
          （最長は {dateTime(slowest.at)} の{timingWhat(kind, slowest.what)}。{breakdown(slowest)}）
        </span>
      </dd>
    </>
  );
}

function Recent({ timings }) {
  const rows = ['tick', 'save']
    .flatMap((kind) => (timings?.[kind] || []).map((entry) => ({ kind, entry })))
    .filter(({ entry }) => entry && Number.isFinite(entry.totalMs))
    .sort((a, b) => String(b.entry.at).localeCompare(String(a.entry.at)));
  if (!rows.length) return null;
  return (
    <details className="online-tick-howto">
      <summary>直近の記録</summary>
      <div className="online-tick-timings-scroll">
        <table className="online-tick-timings-table">
          <thead>
            <tr>
              <th>日時</th>
              <th>内容</th>
              <th>合計</th>
              {TIMING_PHASES.map(([key, label]) => (
                <th key={key}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ kind, entry }, i) => (
              <tr key={`${kind}-${entry.at}-${i}`}>
                <td>{dateTime(entry.at)}</td>
                <td>{timingWhat(kind, entry.what)}</td>
                <td className="is-num">
                  <b>{seconds(entry.totalMs)}</b>
                </td>
                {TIMING_PHASES.map(([key]) => (
                  <td key={key} className="is-num">
                    {Number.isFinite(entry[`${key}Ms`]) ? seconds(entry[`${key}Ms`]) : '—'}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/** 処理の時間（`TickHealthAdmin` の中） */
export function ServerTimings({ timings }) {
  const verdict = timingVerdict(timings);
  return (
    <div className="online-tick-timings" aria-label="処理の時間">
      <h3>処理の時間</h3>
      {verdict ? (
        <p className={`online-tick-verdict is-${verdict.level}`} role="status">
          <b>{verdict.title}</b>
          {verdict.detail && <span>{verdict.detail}</span>}
        </p>
      ) : (
        <p className="online-muted">まだ記録がありません。次に自動進行か保存が行われると残ります。</p>
      )}
      {verdict && (
        <dl className="online-tick-facts">
          <Summary label="毎日の自動進行" kind="tick" summary={summarizeTimings(timings, 'tick')} />
          <Summary label="操作の保存" kind="save" summary={summarizeTimings(timings, 'save')} />
          <dt>1回の上限</dt>
          <dd>
            {SERVER_TIME_LIMIT_SECONDS}秒（Vercel。超えると打ち切られます）
          </dd>
        </dl>
      )}
      <Recent timings={timings} />
    </div>
  );
}
