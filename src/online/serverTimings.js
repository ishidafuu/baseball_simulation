// ============================================================
// サーバーの処理時間のまとめ（リーグ管理の「自動進行の点検」の「処理の時間」。`ServerTimings.jsx`）。
//
// ⚠ 監査 2026-12-04（B4）: 本番では時間を測っておらず、毎日の自動進行が Vercel の上限（300秒）に
//    近づいても、打ち切られて止まるまで気づけなかった。記録はサーバーが公開のたびに残す
//    （`server/storage/timings.mjs`、本番は管理行の `views._timings`）。ここは画面に出す形に読むだけ。
// ============================================================

/**
 * 1回の上限（秒）。`vercel.json` の `functions["api/online.mjs"].maxDuration` と同じにすること
 * （`online-timings-check` が照合する）。
 */
export const SERVER_TIME_LIMIT_SECONDS = 300;
/** 最長がこれ（上限に対する割合）を超えたら黄色 */
export const TIME_WARN_SHARE = 0.3;
/** 最長がこれを超えたら赤。定期処理は記録の外（呼び出しの受け付け・届いた時刻の書き込み）にも少しかかる */
export const TIME_BAD_SHARE = 0.6;

/** 内訳の名前（記録の `<名前>Ms`）と画面の言い方。並びは処理の順 */
export const TIMING_PHASES = [
  ['claim', '順番待ち'],
  ['read', '読み込み'],
  ['run', '処理'],
  ['views', '画面用の写し'],
  ['archive', '索引の書き出し'],
  ['write', '保存の書き出し'],
  // 下の2つは上の読み込み・書き出しの中の時間（足すと合計を超える）
  ['unzip', '展開（合計）'],
  ['zip', '圧縮（合計）'],
];

/** 定期処理が何をしたか（`tickWhat`） */
const TICK_WHAT = { day: '1ターン進行', phase: '締め切りの自動決定', other: 'そのほか' };
/** 命令の種類（`LeagueService.command` の `type`）の言い方。無いものは名前のまま */
export const SAVE_WHAT = {
  lineup: 'スタメン・起用の保存',
  submit: '手続きの提出',
  tradeOffer: 'トレードの申し込み',
  tradeRespond: 'トレードの返事',
  step: '1ターン進める（手で）',
  resolve: '手続きを締める（手で）',
  campRound: 'キャンプ',
  create: 'リーグを作る',
  reset: '作り直し',
  backup: '退避',
  restore: '復元',
  join: '参加',
  profile: '球団の設定',
  staff: '指導者',
  staffModes: '指導者の方針',
  starterPick: '予告先発',
  challenge: '練習試合の申し込み',
  challengeRespond: '練習試合の返事',
  freeAgentClaim: '自由契約の獲得',
  pause: '止める',
  resume: '再開',
  migrate: '移行',
  convert: '守備位置の変更',
  teamFace: '主将・永久欠番',
  releaseMember: '球団をCPUに戻す',
  pack: '初期メンバーの選択',
  testmode: '検証モードの切り替え',
};

export const timingWhat = (kind, what) =>
  kind === 'tick' ? TICK_WHAT[what] || TICK_WHAT.other : SAVE_WHAT[what] || what || '操作';

/** ミリ秒を「1.2秒」「0.3秒」「125秒」のように */
export const seconds = (ms) => {
  if (!Number.isFinite(ms)) return '—';
  const s = ms / 1000;
  return `${s >= 100 ? Math.round(s) : s >= 10 ? s.toFixed(1) : s.toFixed(2)}秒`;
};

const listOf = (timings, kind) =>
  (Array.isArray(timings?.[kind]) ? timings[kind] : []).filter(
    (e) => e && Number.isFinite(e.totalMs),
  );

/**
 * 種類ごとのまとめ。記録が無ければ null。
 * @returns {{ count: number, avgMs: number, maxMs: number, slowest: object, share: number,
 *             level: 'ok'|'warn'|'bad' } | null}
 */
export function summarizeTimings(timings, kind) {
  const list = listOf(timings, kind);
  if (!list.length) return null;
  const slowest = list.reduce((a, b) => (b.totalMs > a.totalMs ? b : a));
  const avgMs = list.reduce((sum, e) => sum + e.totalMs, 0) / list.length;
  const share = slowest.totalMs / (SERVER_TIME_LIMIT_SECONDS * 1000);
  const level = share >= TIME_BAD_SHARE ? 'bad' : share >= TIME_WARN_SHARE ? 'warn' : 'ok';
  return { count: list.length, avgMs, maxMs: slowest.totalMs, slowest, share, level };
}

/**
 * 画面の判定の帯（定期処理と保存のうち、悪いほう）。記録がまだ無ければ null。
 * @returns {{ level: 'ok'|'warn'|'bad', title: string, detail: string } | null}
 */
export function timingVerdict(timings) {
  const tick = summarizeTimings(timings, 'tick');
  const save = summarizeTimings(timings, 'save');
  if (!tick && !save) return null;
  const order = { ok: 0, warn: 1, bad: 2 };
  const worst = [tick, save].filter(Boolean).reduce((a, b) => (order[b.level] > order[a.level] ? b : a));
  const pct = Math.round(worst.share * 100);
  const limit = `上限${SERVER_TIME_LIMIT_SECONDS}秒`;
  if (worst.level === 'bad')
    return {
      level: 'bad',
      title: `処理の時間が上限に近づいています（最長 ${seconds(worst.maxMs)}、${limit}の${pct}%）`,
      // ⚠ 打ち切りを数えて止めるのは定期処理だけ（`ATTEMPT_LIMIT`）。操作の保存は打ち切られて失敗するだけ
      detail: `${
        worst === tick
          ? '上限を超えると処理が打ち切られ、3回続くとリーグが止まります。'
          : '上限を超えるとその操作が打ち切られ、保存されません。'
      }下の「直近の記録」を開発の担当へ送ってください。`,
    };
  if (worst.level === 'warn')
    return {
      level: 'warn',
      title: `処理の時間が伸びています（最長 ${seconds(worst.maxMs)}、${limit}の${pct}%）`,
      detail: 'まだ余裕はありますが、年を重ねるほど伸びます。ときどき見てください。',
    };
  return {
    level: 'ok',
    title: `処理の時間は余裕があります（最長 ${seconds(worst.maxMs)}、${limit}の${pct}%）`,
    detail: '',
  };
}
