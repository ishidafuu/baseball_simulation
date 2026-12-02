// ============================================================
// 投手の率（防御率・WHIP）。一人用の画面はみなここで計算する。
//
// ⚠ 監査 2026-11-30: 防御率の式が画面ごとに書かれ、`自責点÷(アウト÷3)×9` と `自責点×27÷アウト`、
//    `自責点÷アウト×27` が混ざっていた。どれも数学上は同じだが、浮動小数の丸めで 0.01 ずれた
//    （自責点1・アウト40 で 0.67 と 0.68）。契約更改・キャンプ・試合前の小窓と3回食い違ったので1か所にする。
// ⚠ `inningsPitched` は**アウト数**（投球回×3）で持つ（一人用・オンラインとも）。
// ⚠ 表示は `toFixed(2)`（一人用のチーム画面が流用するオンラインの選手成績の表 `statsView.js` の `decimal` と同じ）。
//    オンラインの「今日の一戦」（`todayGame.js`）だけは、アプリと合わせるため先に百分の一に丸めている。
// ============================================================

/** 防御率（自責点×27÷アウト）。アウトが0なら null */
export function eraValue(earnedRuns, outs) {
  return outs > 0 ? ((earnedRuns || 0) * 27) / outs : null;
}

/** 投球成績（`{ earnedRuns, inningsPitched }`）の防御率。投げていなければ null */
export const eraOf = (pitching) => eraValue(pitching?.earnedRuns, pitching?.inningsPitched || 0);

/** WHIP（(四球＋被安打)÷投球回）。アウトが0なら null */
export const whipOf = (pitching) => {
  const outs = pitching?.inningsPitched || 0;
  return outs > 0 ? (((pitching.walks || 0) + (pitching.hits || 0)) * 3) / outs : null;
};

/** 9回あたりの奪三振（K/9）。アウトが0なら null */
export const k9Of = (pitching) => {
  const outs = pitching?.inningsPitched || 0;
  return outs > 0 ? ((pitching.strikeouts || 0) * 27) / outs : null;
};

/** 9回あたりの与四球（BB/9）。アウトが0なら null */
export const bb9Of = (pitching) => {
  const outs = pitching?.inningsPitched || 0;
  return outs > 0 ? ((pitching.walks || 0) * 27) / outs : null;
};

/** 率を2桁の文字にする。null なら `empty` */
export function formatRate(value, empty = '-') {
  if (value == null || !Number.isFinite(value)) return empty;
  return value.toFixed(2);
}

/** 防御率の文字（`formatRate(eraOf(pitching))`） */
export const formatEra = (pitching, empty = '-') => formatRate(eraOf(pitching), empty);
