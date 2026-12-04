// ============================================================
// サーバーの処理時間の記録（リーグ管理の「自動進行の点検」に出す。`src/online/TickHealth.jsx`）。
//
// ⚠ 監査 2026-12-04（B4）: 毎日の自動進行は手元の2人リーグで平均約0.2秒・最長約9秒、
//    Vercel の上限は300秒（`vercel.json` の maxDuration）。本番では時間を測っておらず、
//    年を重ねて上限に近づいても、打ち切られて止まるまで気づけなかった。
//    公開した処理（`transaction`）ごとに、読み・処理・ビュー作り・書き出し（うち圧縮・展開）の
//    時間を残す。本番は管理行の `views._timings`（公開と同じ書き込みに載せるので、表を足さない）、
//    ローカル・検査はメモリに持つ。
// ⚠ 公開そのもの（`online_publish`）の時間は、同じ書き込みに載せるので入らない（往復1回、通常は短い）。
// ⚠ 打ち切られた回（300秒を超えた）は公開まで行かないので残らない。その回は「試行の印」
//    （`markAttempt`）が数え、続けば止めて理由を出す。ここは**上限に近づいたことに先に気づく**ための記録。
// ============================================================

/** 種類ごとに残す回数（新しい順）。1回ぶんは200バイトほど */
export const TIMINGS_KEEP = 20;

/**
 * 1回の処理の時間を測る道具。`time(名前, 関数)` で同期・非同期どちらも測って足し込む。
 * 同じ名前は足し算（部分を並べて上げたときの圧縮など）。
 */
export function createStopwatch(now = () => performance.now()) {
  const started = now();
  const spent = {};
  const add = (name, ms) => {
    spent[name] = (spent[name] || 0) + ms;
  };
  const time = (name, fn) => {
    const from = now();
    let result;
    try {
      result = fn();
    } catch (error) {
      add(name, now() - from);
      throw error;
    }
    if (result && typeof result.then === 'function')
      return result.finally(() => add(name, now() - from));
    add(name, now() - from);
    return result;
  };
  return {
    time,
    add,
    /** 始めてからの合計と内訳（ミリ秒、整数） */
    result: () => ({
      totalMs: Math.round(now() - started),
      ...Object.fromEntries(Object.entries(spent).map(([k, v]) => [`${k}Ms`, Math.round(v)])),
    }),
  };
}

/** `watch` が無いときもそのまま動かす（読むだけの経路など、測らない呼び出し） */
export const timed = (watch, name, fn) => (watch ? watch.time(name, fn) : fn());

/**
 * 残さない処理（ログイン・在席・ログアウト・招待）。軽くて回数が多く、残すと重い保存
 * （提出・キャンプなど）の記録を押し出す。
 */
const HOUSEKEEPING = new Set(['login', 'presence', 'logout', 'invite']);

/**
 * 種類（`transaction` の `label`）。定期処理は 'tick'、それ以外の公開は 'save'。
 * 残さない処理は null
 */
export const timingKind = (label) =>
  label === 'tick' ? 'tick' : HOUSEKEEPING.has(label) ? null : 'save';

/** 命令の種類を残すときの形（名前の表に無い文字は落とす） */
const cleanWhat = (what) =>
  typeof what === 'string' && /^[\w:-]{1,40}$/.test(what) ? what : undefined;

/**
 * 定期処理の1回が何をしたか（`LeagueService.tick` の返り値から）。
 * 'phase' … 締め切りの自動決定、'day' … 1日（1ターン）進めた、'other' … 移行・止めただけなど
 */
export const tickWhat = (value) =>
  value?.autoResolved ? 'phase' : value?.advanced ? 'day' : 'other';

/**
 * 前の記録に1回ぶんを足した新しい記録を返す（前の記録は変えない）。
 * @param {{ tick?: object[], save?: object[] } | null | undefined} previous
 * @param {{ at: string, label?: string, value?: unknown, mode?: string, attempts?: number,
 *           [k: string]: unknown }} entry
 *   `value` … 処理の返り値（定期処理なら何をしたかを読む。記録には残さない）
 */
export function pushTiming(previous, { label, value, ...entry }) {
  const kind = timingKind(label);
  const base = previous && typeof previous === 'object' && !Array.isArray(previous) ? previous : {};
  if (!kind) return previous ?? null;
  const list = Array.isArray(base[kind]) ? base[kind] : [];
  const what = kind === 'save' ? cleanWhat(label) : tickWhat(value);
  const item = { ...entry, ...(what ? { what } : {}) };
  return {
    tick: Array.isArray(base.tick) ? base.tick : [],
    save: Array.isArray(base.save) ? base.save : [],
    [kind]: [item, ...list].slice(0, TIMINGS_KEEP),
  };
}
