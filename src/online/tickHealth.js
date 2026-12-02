// ============================================================
// 自動進行の点検（リーグ管理の「自動進行の点検」。`TickHealth.jsx`）。
//
// ⚠ いしだ 2026-11-30「リーグ管理に、対策画面を入れて下さい」。開幕の夜、Supabase の cron の
//    ジョブ `online-turn` が**存在しない Supabase の関数**（`…supabase.co/functions/v1/…`）を直に
//    叩いていて、5分ごとに 404 が返り続けた。cron 自体は「succeeded」、画面は「開幕待ち・進行中」の
//    ままで、**どこにも止まっていると出なかった**。気づいたのは8時間後（10ターン遅れ）。
//    定期処理が届くたびに時刻を残し（`online_control.last_tick_at`。`noteTick`）、ここで
//    「届いているか」「届いているのに予定を過ぎていないか」を判定して、管理者に直し方まで出す。
// ⚠ 時刻を残すのは**合言葉が通った後**（`LeagueService.tick` の入口）。合言葉の食い違い（401）や
//    呼び出し先の誤り（404）は「届いていない」に入る。
// ⚠ 判定は**届いた時刻と予定の時刻だけ**で行う。cron の中身・返事（`net._http_response`）は
//    サーバーからは読めないので、画面は「どこを見るか」を SQL つきで案内する。
// ============================================================

/** cron の刻み（分）。届いた時刻がこれの3回ぶんより古ければ「届いていない」 */
export const TICK_EVERY_MINUTES = 5;
/** 届いていないとみなすまでの時間（分）。cron の刻み3回ぶん（1回の取りこぼしでは騒がない） */
export const TICK_SILENT_MINUTES = TICK_EVERY_MINUTES * 3;
/** 予定の時刻を過ぎても進んでいないとみなすまでの時間（分）。1回の進行は長くて数分かかる */
export const TICK_OVERDUE_MINUTES = 10;

export const minutesBetween = (from, to) => (Date.parse(to) - Date.parse(from)) / 60000;

// ── 画面（`TickHealth.jsx`）に出す SQL ──────────────────────
// ⚠ `supabase/cron.example.sql`・`supabase/migrations/202611300001_online_tick_seen.sql` と同じにすること。
//    食い違うと `online-tick-health-check` が落ちる（片方だけ直して、画面の手順が本番と違う形を案内しないように）
export const SQL_JOB = `select jobname, schedule, active, command
from cron.job;`;

export const SQL_RESPONSES = `select created, status_code, left(content::text, 200) as body
from net._http_response
order by created desc limit 10;`;

export const SQL_REGISTER = `select cron.schedule('online-turn', '*/5 * * * *', $command$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'online_tick_url' limit 1),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'online_cron_secret' limit 1)
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 290000
  );
$command$);`;

export const SQL_URL = `select name, decrypted_secret
from vault.decrypted_secrets
where name = 'online_tick_url';`;

export const SQL_SETUP = `alter table public.online_control
  add column if not exists last_tick_at timestamptz;
notify pgrst, 'reload schema';`;

/**
 * 点検の結果。
 * @param {{ now: string, lastTickAt?: string|null, unsupported?: boolean, local?: boolean,
 *           status?: string|null, nextAdvanceAt?: string|null, phaseDeadline?: string|null,
 *           error?: string|null }} s
 * @returns {{ level: 'ok'|'bad'|'warn'|'info', key: string, title: string, detail: string,
 *             silentMinutes: number|null, overdueMinutes: number|null }}
 *   `key` … 直し方の案内を選ぶための印（`silent`・`overdue`・`error`・`paused`・`setup`・`local`・`ok`・`idle`）
 */
export function tickHealth({
  now,
  lastTickAt = null,
  unsupported = false,
  local = false,
  status = null,
  nextAdvanceAt = null,
  phaseDeadline = null,
  error = null,
}) {
  const silentMinutes = lastTickAt ? minutesBetween(lastTickAt, now) : null;
  // 予定を過ぎた時間。進行中なら次の進行、手続き中なら締め切り
  const due =
    status === 'running' ? nextAdvanceAt : status === 'waiting' ? phaseDeadline : null;
  const overdueMinutes = due ? Math.max(0, minutesBetween(due, now)) : null;
  const out = (level, key, title, detail) => ({
    level,
    key,
    title,
    detail,
    silentMinutes,
    overdueMinutes,
  });
  // ⚠ 止めた・エラーで止まったときは、呼び出しが届いていても進まないのが正しい。先に言う
  if (status === 'error')
    return out(
      'bad',
      'error',
      'エラーで止まっています',
      `${error || '自動進行が失敗して止まりました。'} 原因を確かめてから、上の「再開」を押してください。`,
    );
  if (status === 'paused')
    return out('info', 'paused', '進行を止めています', '「再開」を押すまで、自動では進みません。');
  // ローカルの開発サーバーには cron が無い（手で進める）
  if (local)
    return out('info', 'local', 'ローカルでは自動進行を使いません', '検証モードの「1ターン進める」で進めてください。');
  if (unsupported)
    return out(
      'warn',
      'setup',
      '点検の準備がまだです',
      '呼び出しが届いた時刻を残す列がまだありません。下の「点検の準備」の SQL を Supabase で1回流してください。',
    );
  const silent = silentMinutes === null || silentMinutes > TICK_SILENT_MINUTES;
  if (silent)
    return out(
      'bad',
      'silent',
      '自動進行の呼び出しが届いていません',
      lastTickAt
        ? `最後に届いたのは${Math.round(silentMinutes)}分前です（ふだんは${TICK_EVERY_MINUTES}分ごと）。Supabase の cron の呼び出し先と合言葉を確かめてください。`
        : 'まだ一度も届いていません。Supabase の cron の呼び出し先と合言葉を確かめてください。',
    );
  if (overdueMinutes !== null && overdueMinutes > TICK_OVERDUE_MINUTES)
    return out(
      'bad',
      'overdue',
      '呼び出しは届いていますが、予定の時刻を過ぎても進んでいません',
      `予定から${Math.round(overdueMinutes)}分過ぎています。呼び出しは本番に届いて合言葉も通っているので、サーバーの処理（Vercel のログ）を確かめてください。`,
    );
  if (!due)
    return out('ok', 'idle', '正常です', `呼び出しは届いています（最後は${Math.max(0, Math.round(silentMinutes))}分前）。`);
  return out(
    'ok',
    'ok',
    '正常です',
    `呼び出しは届いています（最後は${Math.max(0, Math.round(silentMinutes))}分前）。予定どおりに進んでいます。`,
  );
}
