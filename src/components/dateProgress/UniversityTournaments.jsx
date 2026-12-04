// 日程画面の右列（大学モード）: 全日本大学野球選手権・明治神宮野球大会のトーナメント表。
// DateProgressScreen.jsx から切り出した。順位表は共通の LeagueStandings を使う。
import Collapse from './Collapse.jsx';
import { renderBracketWithLines as renderBracketWithLinesImpl } from './bracketRenderer.jsx';

const UniversityTournaments = ({ seasonData, userTeamName, showUcTournament, setShowUcTournament, showMjTournament, setShowMjTournament }) => {
  // ブラケット描画は bracketRenderer.jsx（userTeamName を渡す薄いラッパー）
  const renderBracketWithLines = (bracket, teamDefsMap = null) =>
    renderBracketWithLinesImpl(bracket, teamDefsMap, userTeamName);

  const uc = seasonData.universityChampionship;
  const mj = seasonData.meijiJingu;
  if (!uc?.generated && !mj?.generated) return null;

  return (
    <div className="space-y-3 mb-3">
      {/* 全日本大学野球選手権大会 */}
      {uc?.generated && (
        <div className="bg-gradient-to-b from-gray-800 to-gray-900 rounded-2xl p-3 shadow-xl border border-orange-700/30">
          <h2
            className="text-sm font-bold text-orange-400 mb-2 flex items-center justify-between cursor-pointer select-none"
            onClick={() => setShowUcTournament(v => !v)}
          >
            <span>全日本大学野球選手権大会</span>
            <span className="text-xs text-gray-400">{showUcTournament ? '▲' : '▼'}</span>
          </h2>
          <Collapse open={showUcTournament}>
            {uc.champion && (
              <div className="bg-orange-900/30 border border-orange-700/50 rounded-lg p-2 mb-2 text-center">
                <span className="text-orange-400 font-bold">優勝: {uc.champion}</span>
                {uc.runnerUp && <span className="text-gray-300 ml-2">準優勝: {uc.runnerUp}</span>}
              </div>
            )}
            {uc.bracket && renderBracketWithLines(uc.bracket)}
          </Collapse>
        </div>
      )}

      {/* 明治神宮野球大会 */}
      {mj?.generated && (
        <div className="bg-gradient-to-b from-gray-800 to-gray-900 rounded-2xl p-3 shadow-xl border border-red-700/30">
          <h2
            className="text-sm font-bold text-red-400 mb-2 flex items-center justify-between cursor-pointer select-none"
            onClick={() => setShowMjTournament(v => !v)}
          >
            <span>明治神宮野球大会</span>
            <span className="text-xs text-gray-400">{showMjTournament ? '▲' : '▼'}</span>
          </h2>
          <Collapse open={showMjTournament}>
            {mj.champion && (
              <div className="bg-red-900/30 border border-red-700/50 rounded-lg p-2 mb-2 text-center">
                <span className="text-red-400 font-bold">優勝: {mj.champion}</span>
                {mj.runnerUp && <span className="text-gray-300 ml-2">準優勝: {mj.runnerUp}</span>}
              </div>
            )}
            {mj.bracket && renderBracketWithLines(mj.bracket)}
          </Collapse>
        </div>
      )}
    </div>
  );
};

export default UniversityTournaments;
