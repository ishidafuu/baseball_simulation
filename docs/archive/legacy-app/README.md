# Vite移行前の資料

このフォルダーのHTML・ビルドスクリプト・計画書は履歴保存用です。現在のゲームはルートの `index.html` と `src/` をViteでビルドします。旧 `build.js` は現在のディレクトリ構造で動作しません。

旧チームエディターも `team-editor.html` と `js/` を一緒にここへ移しました。エディターを使う場合は、現行の `src/teams-data.js` との同期を確認してください。

2026-12-06 に、一番上にあった移行前の資料もここへ移しました: `開発ガイド.md`（今は無い `SPECIFICATION.md`・`GAME_FLOW.md` を前提にした手順書。今の決まりは `CLAUDE.md`）、`TEAM_EDITOR_README.md`（旧チームエディターの説明）、`scripts/simulate-meet-vs-power.js`（どこからも呼ばれていなかった計測。import の相対パスは移す前のまま）。
