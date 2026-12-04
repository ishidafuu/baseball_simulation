// 「試合スキップ」した自分の試合の結果を、画面の下に少しの間（8秒）出す。
// DateProgressScreen.jsx から切り出したフックと、出す枠。
import { useState, useEffect } from 'react';

// 「試合スキップ」した自分の試合（id）。結果を画面の上に少しの間出す。
// ⚠ 以前は何も出ず、日付だけが進んで、勝ったのか負けたのかはカレンダーの小さな ○● を探すしかなかった
export function useSkipNotice() {
  const [skipNoticeGameId, setSkipNoticeGameId] = useState(null);
  useEffect(() => {
    if (!skipNoticeGameId) return undefined;
    const t = setTimeout(() => setSkipNoticeGameId(null), 8000);
    return () => clearTimeout(t);
  }, [skipNoticeGameId]);
  return [skipNoticeGameId, setSkipNoticeGameId];
}

// スキップした試合の結果（8秒で消える）
export const SkipResultNotice = ({ seasonData, userTeamName, skipNoticeGameId, setSkipNoticeGameId }) => {
  const g = skipNoticeGameId != null ? (seasonData.schedule || []).find(x => x.id === skipNoticeGameId) : null;
  if (!g?.result || g.result.cancelled) return null;
  const mine = g.home === userTeamName ? g.result.homeScore : g.result.awayScore;
  const theirs = g.home === userTeamName ? g.result.awayScore : g.result.homeScore;
  const verdict = mine > theirs ? { label: '○ 勝ち', cls: 'text-green-400' } : mine < theirs ? { label: '● 負け', cls: 'text-red-400' } : { label: '△ 引き分け', cls: 'text-gray-200' };
  return (
    <div role="status" className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 bg-surface-2 border border-gray-600 rounded-xl shadow-2xl px-4 py-2.5 flex items-center gap-3 text-white whitespace-nowrap">
      <span className="text-xs text-gray-300">試合結果{g.date ? ` ${g.date.month}/${g.date.day}` : ''}</span>
      <span className="font-bold tabular-nums">{g.away} {g.result.awayScore} - {g.result.homeScore} {g.home}</span>
      <span className={`font-bold ${verdict.cls}`}>{verdict.label}</span>
      <button type="button" onClick={() => setSkipNoticeGameId(null)} aria-label="閉じる" className="text-gray-300 hover:text-white px-1">✕</button>
    </div>
  );
};
