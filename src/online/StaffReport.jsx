import React from 'react';
import { useTradeStart } from './tradeStart.js';

// ============================================================
// 編成会議（自球団。PC のチーム分析、スマホWeb の選手）。もしもの作戦とトレード調査。
// ⚠ 文はサーバーが作る（`server/staffReport.mjs`）。アプリ（`TeamAnalysisScreen.kt` の StaffReportCard）と同じ並び。
// ⚠ トレード案は「トレード画面で開く」で、相手と選手を入れたトレードの画面へ移るだけ（送るのは人）。
//    窓口（`useTradeStart`）が無いところ（スマホWeb）ではボタンを出さない。
// ⚠ 作戦は「方針・采配へ」で開くだけ。勝手に替えない
// ============================================================

// `fold`: 畳んで出す（スマホWeb の選手。名簿が画面の高さいっぱいに伸びて中で流れる形なので、
//   開いたままだと名簿が潰れて行の上に重なり、名簿の行が押せなかった。監査 2026-12-02）
export default function StaffReport({ report, open, fold = false }) {
  const startTrade = useTradeStart();
  if (!report) return null;
  const title = `編成会議（${report.games}試合の時点）`;
  const Box = fold ? 'details' : 'section';
  return (
    <Box className="online-card online-diagnosis online-staff-report" aria-label="編成会議">
      {fold ? (
        <summary>
          <h2>{title}</h2>
        </summary>
      ) : (
        <h2>{title}</h2>
      )}
      <p className="online-muted">
        スタッフが{report.every}試合ごとに、裏で作戦を替えた試合を戦わせて比べ、調べた時点でCPU球団が受けるトレードを探しています（その後の試合で変わることがあります）。
        本物の試合・成績には何も残りません。
      </p>
      <h3>もしもの作戦</h3>
      <div className="online-news-list">
        {report.whatIf.map((row) => (
          <article key={row.key}>
            <span>{row.text}</span>
          </article>
        ))}
        {!report.whatIf.length && (
          <article>
            <span>まだ試していません。</span>
          </article>
        )}
      </div>
      {open && report.whatIf.length > 0 && (
        <p>
          <button onClick={() => open('tactics')}>方針・采配へ</button>
        </p>
      )}
      <h3>トレード調査</h3>
      <div className="online-news-list">
        {report.trades.map((t) => (
          <article key={`${t.to}:${t.get.map((p) => p.id).join(',')}`}>
            <span>{t.text}</span>
            {startTrade && (
              <button
                onClick={() =>
                  startTrade(t.to, t.get[0], {
                    give: t.give.map((p) => p.id),
                    get: t.get.map((p) => p.id),
                  })
                }
              >
                トレード画面で開く
              </button>
            )}
          </article>
        ))}
        {!report.trades.length && (
          <article>
            <span>いまCPU球団が受けて、こちらの戦力が上がる交換は見つかりませんでした。</span>
          </article>
        )}
      </div>
    </Box>
  );
}
