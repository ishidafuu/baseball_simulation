// 新しい見た目の文脈。⚠ **オンラインはいつも入**（いしだ 2026-11-29「新しい見た目で確定、古い見た目削除」。
//   それまでは端末ごとの入／切があった）。`OnlineApp` だけが `on: true` で渡す。
// ⚠ 一人用の画面はこの文脈の外にある（一人用の画面がオンラインの部品を借りるとき）ので、いつも切。
//   部品の「切」の枝は一人用のために残っている（一人用は明るい紙の意匠で、別の見た目）。
import { createContext, useContext } from 'react';

/** 前に入／切を覚えていた鍵。もう読まないので、開いたときに消す */
export const LOOK_KEY = 'baseball-online-look-v1';
export function forgetLookSetting() {
  try {
    globalThis.localStorage?.removeItem(LOOK_KEY);
  } catch {
    // 保存領域が使えない（プライベートブラウズなど）ときは何もしない
  }
}

/**
 * `on` 入（オンライン）／切（一人用）、`ownTeam` 自球団の内部名（顔の帽子に使う）、
 * `baselineOf(team)` その球団の部の平均（成績の S〜F の札の物差し。`statGrade.js`）
 */
export const LookContext = createContext({ on: false, ownTeam: null, baselineOf: () => null });
export const useLook = () => useContext(LookContext);
