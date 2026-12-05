// ============================================================
// 采配の試合: 試合の記録（gameLog）に足す。新しい50件だけ持つ（描画を軽くするため）。
// ⚠ setGameLog(prev => [...prev, …]) と直に書かないこと。以前はバントのファウルと選手交代の行だけ
//    上限を通らず、長い試合で記録が伸び続けていた。足すところは全部ここを通す
// ============================================================
export const GAME_LOG_LIMIT = 50;

export function appendGameLog(prev, ...entries) {
  const updated = [...prev, ...entries];
  return updated.length > GAME_LOG_LIMIT ? updated.slice(-GAME_LOG_LIMIT) : updated;
}
