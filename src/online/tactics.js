// 対人版の事前方針。未指定なら既存の自動試合と同じ判断・乱数消費を保つ。
export const STRATEGY_FIELDS = {
  batting: [
    '打撃方針',
    { balanced: 'バランス', patient: '慎重', aggressive: '積極' },
  ],
  pitching: [
    '投球方針',
    { balanced: 'バランス', strikeout: '三振狙い', contact: '打たせて取る' },
  ],
  baseRunning: [
    '走塁方針',
    {
      normal: '標準',
      aggressive: '積極',
      conservative: '慎重',
      never: '盗塁しない',
    },
  ],
  defense: [
    '守備方針',
    { normal: '標準', infield_in: '前進守備', shift: '守備シフト' },
  ],
};
export const STARTER_ROLES = {
  auto_s: 'おまかせ',
  ace: 'ゲームメーカー',
  complete: '完投型',
  quality: '勝ち権利型',
  short: 'ショートスターター',
  opener: 'オープナー',
};
export const RELIEF_ROLES = {
  auto_r: 'おまかせ',
  long: 'ロングリリーフ',
  ace_relief: '中継ぎエース',
  setup: 'セットアッパー',
  closer: 'クローザー',
  onepoint: 'ワンポイント',
  behind: 'ビハインド',
  mopup: '敗戦処理',
};
export const TACTIC_FIELDS = {
  sacrificeBunt: [
    '送りバント',
    { auto: 'AI判断', avoid: '控えめ', aggressive: '積極的', never: 'しない' },
  ],
  squeeze: [
    'スクイズ',
    { auto: 'AI判断', avoid: '控えめ', aggressive: '積極的', never: 'しない' },
  ],
  safetyBunt: [
    'セーフティバント',
    { auto: 'AI判断', avoid: '控えめ', aggressive: '積極的', never: 'しない' },
  ],
  pinchHit: ['代打', { auto: 'AI判断', never: '使わない' }],
  pinchHitFrom: [
    '代打を使い始める回',
    {
      0: 'AI判断',
      5: '5回以降',
      6: '6回以降',
      7: '7回以降',
      8: '8回以降',
      9: '9回以降',
    },
  ],
  defensiveSub: ['守備固め', { auto: 'AI判断', never: '使わない' }],
  defenseFrom: [
    '守備固めを使い始める回',
    { 0: 'AI判断', 7: '7回以降', 8: '8回以降', 9: '9回以降' },
  ],
  hook: [
    '先発の不調時の交代',
    { auto: '標準', early: '早めに交代', patient: '長めに任せる' },
  ],
  starterLimit: [
    '先発の球数上限',
    {
      0: '役割・スタミナで判断',
      60: '最大60球',
      80: '最大80球',
      100: '最大100球',
      120: '最大120球',
    },
  ],
  // ⚠ 疲れた野手をその日だけ控えと入れ替える目安（先方要望 2026-11-21「放置で見られない時間が多いので、
  //    ある程度の疲労が溜まると控えと入れ替えるシステムが欲しい」）。入れ替えそのものは前から全球団に
  //    効いている（`server/dailyLineup.mjs` の `restTiredFielders`。疲労80から）。ここで早め・遅めを選べる。
  //    疲労の値は `src/online/shared.js` の `REST_LINES`。指導者は決めない（`TACTIC_OWNERS` に無い）
  //    ⚠ 2026-11-30 に疲労20〜100の10刻み（9つ）から選ぶ形にした（いしだ「トグル型にして、自分で決められるように」）。
  //    並びは低い順。既定は標準（80）で、**最初の値ではない**ので `TACTIC_DEFAULTS` で名指しする
  restLine: [
    '疲れた野手を休ませる目安（疲労）',
    {
      rest20: '20',
      rest30: '30',
      rest40: '40',
      rest50: '50',
      early: '60',
      rest70: '70',
      standard: '80（標準）',
      rest90: '90',
      late: '100',
    },
  ],
};

/**
 * 自動采配のまとまり（名前・説明・入る項目）。PC（`DesktopTactics.jsx`）とスマホ（`MobileTactics.jsx`）が
 * どちらもこれを読む（先方要望 #10-7。以前は PC が「代打・守備固め」「継投」、スマホが「代打・守備固め・休養」
 * 「先発の交代」と、同じ設定が端末で別の名前だった）。
 * ⚠ `TACTIC_FIELDS` に項目を足したら、どれかに入れる（入れ忘れた項目は最後のまとまりに足して出す）
 */
const TACTIC_GROUP_LIST = [
  {
    id: 'bunt',
    title: 'バント',
    note: 'AIが状況を見てバントを選ぶ範囲です。',
    keys: ['sacrificeBunt', 'squeeze', 'safetyBunt'],
  },
  {
    id: 'bench',
    title: '代打・守備固め・休養',
    note: '控えの野手を使う範囲と、疲れた野手を休ませる目安です。',
    keys: ['pinchHit', 'pinchHitFrom', 'defensiveSub', 'defenseFrom', 'restLine'],
  },
  {
    id: 'pitching',
    title: '継投',
    note: '球数上限は役割の上限より低い場合に打席の区切りで判断し、疲労限界による交代は維持します。',
    keys: ['hook', 'starterLimit'],
  },
];
const TACTIC_GROUPED = new Set(TACTIC_GROUP_LIST.flatMap((g) => g.keys));
export const TACTIC_GROUPS = TACTIC_GROUP_LIST.map((g, i, all) =>
  i === all.length - 1
    ? { ...g, keys: [...g.keys, ...Object.keys(TACTIC_FIELDS).filter((k) => !TACTIC_GROUPED.has(k))] }
    : g,
);
/**
 * 方針が能力の数字に足す分（自動試合 `autoSimulation.js` が読む。画面の説明 `strategyEffectText` も同じ表から作る）。
 * ⚠ 足すなら必ず引く分も置く（得だけの方針は作らない。いしだ 2026-11-13）。
 *    数字を変えたら `tools/sim-harness/tactic-strength-probe.mjs`（双子の球団の対戦）で、選んだだけで勝率が動かないことを確かめる。
 * - batting … 打者のミート・パワー・選球眼
 * - defense … 守る野手の守備（内野=一二三遊・捕手・投手 / 外野）
 * 投球方針と走塁方針は数字を変えない（配球・盗塁の回数だけ）。
 */
export const STRATEGY_MODS = {
  batting: {
    patient: { meet: 3, power: -5, eye: 10 },
    aggressive: { meet: -5, power: 8, eye: -5 },
  },
  defense: {
    infield_in: { infield: 10, outfield: -15 },
    shift: { infield: 5, outfield: -10 },
  },
};
/** 方針の中身（数字以外の効き方）。数字は `STRATEGY_MODS` から足して `strategyEffectText` が1行にする */
export const STRATEGY_NOTES = {
  batting: {
    balanced: '能力は変わりません。',
    patient: 'よく見て当てにいく。',
    aggressive: '長打を狙って強く振る。',
  },
  pitching: {
    balanced: '能力は変わりません。配球は捕手に任せる。',
    strikeout: '能力は変わりません。誘い球と変化球を増やし、空振りを取りにいく（四球は増える）。',
    contact: '能力は変わりません。ストライクゾーンで勝負し、ゴロを打たせる球種を選ぶ（四球は減るが打たれやすい）。',
  },
  baseRunning: {
    normal: '能力は変わりません。',
    aggressive: '能力は変わりません。盗塁を試みる回数が約1.5倍。',
    conservative: '能力は変わりません。盗塁を試みる回数が半分以下。',
    never: '盗塁しない。',
  },
  defense: {
    normal: '能力は変わりません。',
    infield_in: '内野は打球に早く追いつくが、外野の間を抜かれやすい。',
    shift: '内野の網を厚くするぶん、外野が手薄になる。',
  },
};
const MOD_LABELS = {
  meet: 'ミート',
  power: 'パワー',
  eye: '選球眼',
  infield: '内野の守備',
  outfield: '外野の守備',
};
const signed = (n) => (n > 0 ? `+${n}` : String(n));
/** 方針1つの効き目の文（PC・スマホの作戦画面、アプリは gen-tables で同じ文） */
export function strategyEffectText(key, value) {
  const note = STRATEGY_NOTES[key]?.[value] || '';
  const mods = STRATEGY_MODS[key]?.[value];
  const nums = mods
    ? Object.entries(mods)
        .map(([k, n]) => `${MOD_LABELS[k] || k}${signed(n)}`)
        .join('・')
    : '';
  return nums ? `${nums}。${note}` : note;
}
/** 方針の既定（各項目の最初の値）。保存に項目が無いときと同じ */
export const STRATEGY_DEFAULTS = Object.fromEntries(
  Object.entries(STRATEGY_FIELDS).map(([key, [, options]]) => [key, Object.keys(options)[0]]),
);
export const TACTIC_DEFAULTS = Object.fromEntries(
  Object.entries(TACTIC_FIELDS).map(([key, [, options]]) => [
    key,
    ['pinchHitFrom', 'defenseFrom', 'starterLimit'].includes(key)
      ? 0
      : key === 'restLine'
        ? 'standard'
        : Object.keys(options)[0],
  ]),
);
export function tacticalChance(chance, setting) {
  return setting === 'never'
    ? 0
    : setting === 'avoid'
      ? chance * 0.5
      : setting === 'aggressive'
        ? Math.min(1, chance * 1.5)
        : chance;
}
export function tacticalPitchLimit(limit, isReliever, tactics) {
  return !isReliever && tactics?.starterLimit > 0
    ? Math.min(limit, tactics.starterLimit)
    : limit;
}
export function tacticalDamageLimit(limit, tactics) {
  return tactics?.hook === 'early'
    ? limit * 0.75
    : tactics?.hook === 'patient'
      ? limit * 1.25
      : limit;
}
export function roleFor(role, starter) {
  return typeof role === 'string' &&
    Object.hasOwn(starter ? STARTER_ROLES : RELIEF_ROLES, role)
    ? role
    : starter
      ? 'auto_s'
      : 'auto_r';
}
