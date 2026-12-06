import React, { useState } from 'react';
import { TeamMark } from './look/Art.jsx';
import { teamLook } from './look/teamLook.js';
import { teamShort } from './gameText.js';
import { trendLines, dayRows, dayText } from './standingsTrend.js';
import { gapText } from './standingsGap.js';

// ============================================================
// 順位の推移（先方 Issue #26 の5）。順位表の部ごとの下に、押して開く折れ線を出す。
// 計算は `standingsTrend.js`（順位はサーバーが今の順位表と同じ関数で決めたもの）。ここは描くだけ。
// ⚠ 押して開く（順位表の高さを動かさない。スマホ 320px でも横にはみ出さない viewBox で縮める）。
// ============================================================

const W = 320;
const H = 190;
const PAD = { left: 8, right: 8, top: 10, bottom: 10 };

export default function StandingsTrend({ series, ownTeam }) {
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState(null);
  const lines = open ? trendLines(series, W, H, PAD) : null;
  if (!series?.days?.length) return null;
  const last = series.days.length - 1;
  const at = pick ?? last;
  const rows = open ? dayRows(series, at) : [];
  const pickFrom = (event) => {
    const box = event.currentTarget.getBoundingClientRect();
    const u = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    setPick(Math.round(u * last));
  };
  return (
    <div className="online-trend">
      <div className="online-actions">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? '順位の推移を閉じる' : '順位の推移を見る'}
        </button>
      </div>
      {lines && (
        <>
          <svg
            className="online-trend-chart"
            viewBox={`0 0 ${W} ${H}`}
            role="img"
            aria-label="順位の推移（縦が順位、横が日付）"
            onPointerMove={pickFrom}
            onPointerDown={pickFrom}
          >
            {lines.teams.map(({ team, points }) => {
              const own = team === ownTeam;
              return (
                <polyline
                  key={team}
                  fill="none"
                  stroke={teamLook(team)?.c1 || '#64748b'}
                  strokeWidth={own ? 3.2 : 1.4}
                  strokeOpacity={own ? 1 : 0.75}
                  strokeLinejoin="round"
                  points={points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
                />
              );
            })}
            <line
              className="online-trend-cursor"
              x1={lines.teams[0].points[at].x}
              x2={lines.teams[0].points[at].x}
              y1={PAD.top - 4}
              y2={H - PAD.bottom + 4}
            />
          </svg>
          <p className="online-trend-day">
            {dayText(series.days[at])}の順位
            {at === last ? '（いま）' : ''}　<small>グラフを押すと日を選べます</small>
          </p>
          <ol className="online-trend-list">
            {rows.map((row) => (
              <li key={row.team} data-own={row.team === ownTeam || undefined}>
                <b>{row.rank}</b>
                <TeamMark team={row.team} size={16} />
                <span>{teamShort(row.team)}</span>
                <small>
                  {row.wins}勝{row.losses}敗　差{gapText(row.gap)}
                </small>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}
