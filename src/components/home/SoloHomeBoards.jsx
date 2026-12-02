import React from 'react';
import { TEAMS_DATA, getTeamAbbreviation } from '../../teams-data.js';
import '../../online/online.css';
import { eraValue } from '../../utils/pitchingRates.js';

// ============================================================
// 一人用のホーム（日程進行）の順位表と個人成績ランキング。
// **オンラインのホームと同じ部品のクラス**（`.online-standings`・`.online-leaders`）で描く
// （先方 Issue #14「一人用のレイアウトをオンラインに寄せて」の3段目）。
// ⚠ 中身（並び・ゲーム差・マジック・規定）は日程進行の側で決めて渡す。ここは見た目だけ。
// ⚠ オンラインの部品のクラスなので `.online.online-desktop.online-embed` の中に置く。
//    中に一人用（Tailwind）のボタンを入れないこと（`.online button` が上書きする）。
// ============================================================

/** 球団の今季のチーム打率・防御率（選手の今季成績を足す。投球回はアウトの数で持つ） */
function teamRates(teamName) {
  const players = TEAMS_DATA[teamName]?.players;
  if (!players) return { avg: null, era: null };
  let hits = 0, atBats = 0, earned = 0, outs = 0;
  for (const p of players) {
    hits += p.seasonStats?.batting?.hits || 0;
    atBats += p.seasonStats?.batting?.atBats || 0;
    earned += p.seasonStats?.pitching?.earnedRuns || 0;
    outs += p.seasonStats?.pitching?.inningsPitched || 0;
  }
  return { avg: atBats > 0 ? hits / atBats : null, era: eraValue(earned, outs) };
}

const rateText = (v) => (v == null ? '—' : v.toFixed(3).replace(/^0\./, '.'));

/**
 * 順位表1枚。
 * @param rows 並べ終えた順位（`{ team, wins, losses, draws, gamesPlayed }`）
 * @param gapOf 順位の行ごとのゲーム差の文字（`(row, index) => string`）
 * @param tagOf 首位の行の印（「M3」「優勝」など。無ければ null）
 * @param withRates チーム打率・防御率の列を出す
 * @param tabs 見出しの下に置く切り替え（大学の春季・秋季）
 */
export function SoloStandings({ title, rows, userTeamName, gapOf, tagOf = () => null, withRates = true, showGap = true, tabs = null, testId }) {
  const rates = withRates ? Object.fromEntries(rows.map((r) => [r.team, teamRates(r.team)])) : {};
  const best = (pick, lower) => {
    const list = rows.map((r) => pick(rates[r.team])).filter((v) => v != null);
    if (!list.length) return null;
    return lower ? Math.min(...list) : Math.max(...list);
  };
  const bestAvg = withRates ? best((x) => x?.avg) : null;
  const bestEra = withRates ? best((x) => x?.era, true) : null;
  return (
    <section className="online-card solo-home-card" data-testid={testId}>
      <h2>{title}</h2>
      {tabs}
      <table className="online-standings">
        <thead>
          <tr>
            <th>球団</th>
            <th title="試合数">試</th>
            <th>勝</th>
            <th>敗</th>
            <th>分</th>
            <th>勝率</th>
            {showGap && <th className="online-standings-gap" title="首位とのゲーム差">差</th>}
            {withRates && <th>打率</th>}
            {withRates && <th>防</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((s, i) => {
            const own = s.team === userTeamName;
            const decided = (s.wins || 0) + (s.losses || 0);
            const rate = decided > 0 ? (s.wins || 0) / decided : 0;
            const r = rates[s.team];
            const tag = tagOf(s, i);
            return (
              <tr key={s.team} className={own ? 'online-own online-own-text' : undefined}>
                {/* ⚠ 順位表は略称（レギュレーションの「略称はカレンダー・順位表で使用」）。正式名は title で読める */}
                <th title={s.team}>
                  <span className={`online-rank${i < 3 ? ` is-podium is-podium-${i + 1}` : ''}`}>{i + 1}</span>
                  {getTeamAbbreviation(s.team)}
                  {own && <small className="online-owner">（あなた）</small>}
                  {tag && <small className="online-move is-race">{tag}</small>}
                </th>
                <td className="online-muted">{s.gamesPlayed ?? (s.wins || 0) + (s.losses || 0) + (s.draws || 0)}</td>
                <td className="is-win">{s.wins || 0}</td>
                <td className="is-loss">{s.losses || 0}</td>
                <td className="online-muted">{s.draws || 0}</td>
                <td className="online-standings-rate" style={{ '--rate': `${Math.max(0, Math.min(100, (rate - 0.3) * 250))}%` }}>
                  {rateText(rate)}
                </td>
                {showGap && <td className="online-standings-gap">{gapOf ? gapOf(s, i) : '—'}</td>}
                {withRates && <td className={r?.avg != null && r.avg === bestAvg ? 'is-best' : undefined}>{rateText(r?.avg)}</td>}
                {withRates && <td className={r?.era != null && r.era === bestEra ? 'is-best' : undefined}>{r?.era == null ? '—' : r.era.toFixed(2)}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

/**
 * 個人成績ランキング（打撃部門・投手部門、各5人）。
 * @param sections `[{ id, label, boxes: [{ title, rows: [{ id, name, teamName, value }], format }] }]`
 * @param note 見出しの横の補足（規定打席・規定投球回）
 * @param tabs 見出しの下に置く切り替え（2リーグ制の 全体・リーグ別）
 */
export function SoloLeaders({ sections, userTeamName, note, tabs = null, empty = false }) {
  return (
    <section className="online-card solo-home-card" data-testid="solo-leaders">
      <h2>
        個人成績ランキング
        {note && <small className="solo-home-note">{note}</small>}
      </h2>
      {tabs}
      {empty ? (
        <p className="online-muted">まだ成績がありません。</p>
      ) : (
        sections.map((section) => (
          <div key={section.id} className="online-leader-section">
            <h3>{section.label}</h3>
            <div className="online-leaders">
              {section.boxes.map((box) => (
                <div key={box.title} className="online-leader-box">
                  <h4>{box.title}</h4>
                  {box.rows.length === 0 ? (
                    <p className="online-muted">該当者なし</p>
                  ) : (
                    <ol>
                      {box.rows.map((row, i) => (
                        <li key={row.id ?? `${row.teamName}:${row.name}`} className={row.teamName === userTeamName ? 'online-own-text' : ''}>
                          <span className="online-leader-rank" data-rank={i + 1}>{i + 1}</span>
                          <span className="online-leader-name" title={row.name}>{row.name}</span>
                          <span className="online-leader-team">{getTeamAbbreviation(row.teamName)}</span>
                          <span className="online-leader-value">{box.format(row.value)}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))
      )}
    </section>
  );
}
