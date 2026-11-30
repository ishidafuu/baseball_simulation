import React, { useCallback, useEffect, useState } from 'react';
import { dateTime } from './api.js';
import { TICK_EVERY_MINUTES } from './tickHealth.js';
import { TURN_MINUTES } from './shared.js';

// ============================================================
// リーグ管理: 自動進行の点検（管理者だけ）。判定は `tickHealth.js`、時刻はサーバーの `tickStatus`。
//
// ⚠ いしだ 2026-11-30「リーグ管理に、対策画面を入れて下さい」。開幕の夜に cron が存在しない
//    関数を叩き続け、画面のどこにも止まっていると出なかった。ここでは
//      ① 呼び出しが届いているか（最後に届いた時刻）
//      ② 届いているのに予定の時刻を過ぎていないか
//    を出し、止まっていれば **Supabase のどこを見て、何を流せば直るか** を SQL つきで出す。
//    管理者はプログラマーではないので、手順は上から順にやれば済む形にする。
// ⚠ SQL の中身は `supabase/cron.example.sql`・`supabase/migrations/202611300001_online_tick_seen.sql`
//    と同じにすること（どちらかを変えたら両方を直す）。
// ============================================================

/** 画面を開いている間の読み直しの間隔（cron の刻みと同じ） */
const RELOAD_MS = TICK_EVERY_MINUTES * 60 * 1000;

const SQL_JOB = `select jobname, schedule, active, command
from cron.job;`;

const SQL_RESPONSES = `select created, status_code, left(content::text, 200) as body
from net._http_response
order by created desc limit 10;`;

const SQL_REGISTER = `select cron.schedule('online-turn', '*/5 * * * *', $command$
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

const SQL_URL = `select name, decrypted_secret
from vault.decrypted_secrets
where name = 'online_tick_url';`;

const SQL_SETUP = `alter table public.online_control
  add column if not exists last_tick_at timestamptz;
notify pgrst, 'reload schema';`;

const ago = (from, now) => {
  const minutes = Math.max(0, Math.round((Date.parse(now) - Date.parse(from)) / 60000));
  if (minutes < 60) return `${minutes}分前`;
  const hours = Math.floor(minutes / 60);
  return `${hours}時間${minutes % 60}分前`;
};

function Sql({ text, label }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await window.navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="online-tick-sql">
      <pre aria-label={label}>{text}</pre>
      {/* 名前は「〇〇をコピー」（招待リンクの「コピー」と取り違えない） */}
      <button type="button" aria-label={`${label}のSQLをコピー`} onClick={copy}>
        {copied ? 'コピーしました' : 'コピー'}
      </button>
    </div>
  );
}

/** 呼び出しが届いていないときの直し方（上から順に） */
function SilentSteps({ tickUrl }) {
  return (
    <ol className="online-tick-steps">
      <li>
        <strong>cron のジョブの中身を見る</strong>（Supabase → SQL Editor）
        <Sql label="cron のジョブ" text={SQL_JOB} />
        <p>
          <code>command</code> に <code>vault.decrypted_secrets</code> が入っていれば正しい形です。
          <code>…supabase.co/functions/…</code> のような URL が直に書いてあれば、それが原因です（3へ）。
          行が無い・<code>active</code> が false なら、3で入れ直します。
        </p>
      </li>
      <li>
        <strong>本番からの返事を見る</strong>
        <Sql label="本番からの返事" text={SQL_RESPONSES} />
        <ul>
          <li>
            <b>404</b>（Requested function was not found など）… 呼び出し先の誤り。3で入れ直し、4で URL を確かめます。
          </li>
          <li>
            <b>401</b> … 合言葉の食い違い。Vault の <code>online_cron_secret</code> と、Vercel の環境変数{' '}
            <code>ONLINE_CRON_SECRET</code> を同じ値にそろえます（値はだれにも送らないこと）。
          </li>
          <li>
            <b>行が無い・時間切れ</b> … 呼び出しそのものが出ていません。Database → Extensions で <code>pg_cron</code> と{' '}
            <code>pg_net</code> が有効か確かめてから、3で入れ直します。
          </li>
        </ul>
      </li>
      <li>
        <strong>正しいジョブで上書きする</strong>（同じ名前のジョブは上書きされます）
        <Sql label="ジョブの入れ直し" text={SQL_REGISTER} />
      </li>
      <li>
        <strong>呼び出し先の URL を確かめる</strong>
        <Sql label="呼び出し先" text={SQL_URL} />
        <p>
          正しい値は <code>{tickUrl}</code> です。違っていれば Project Settings → Vault で直します。
        </p>
      </li>
      <li>
        5分ほど待って、この欄の「点検し直す」を押します。「正常です」になれば直っています。
      </li>
    </ol>
  );
}

/** リーグ管理: 自動進行の点検 */
export function TickHealthAdmin({ adminApi }) {
  const [state, setState] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      setState(await adminApi.tickStatus());
      setLoadError('');
    } catch (error) {
      setLoadError(error.message);
    } finally {
      setLoading(false);
    }
  }, [adminApi]);
  useEffect(() => {
    load();
    const timer = setInterval(load, RELOAD_MS);
    return () => clearInterval(timer);
  }, [load]);
  const health = state?.health;
  // ⚠ 画面の外（検査の描画など）では location が無い。そのときは置き換える場所を示す
  const origin = globalThis.window?.location?.origin || 'https://（本番のURL）';
  const tickUrl = `${origin}/api/online?action=tick`;
  const late = health && ['silent', 'overdue'].includes(health.key);
  return (
    <section className="online-card online-tick-health" aria-label="自動進行の点検">
      <h2>自動進行の点検</h2>
      {loadError && <p className="online-error">{loadError}</p>}
      {!state && !loadError && <p className="online-muted">点検しています…</p>}
      {health && (
        <>
          <p className={`online-tick-verdict is-${health.level}`} role="status">
            <b>{health.title}</b>
            <span>{health.detail}</span>
          </p>
          <dl className="online-tick-facts">
            <dt>最後に届いた呼び出し</dt>
            <dd>
              {state.unsupported
                ? '記録なし（点検の準備がまだです）'
                : state.lastTickAt
                  ? `${dateTime(state.lastTickAt)}（${ago(state.lastTickAt, state.now)}）`
                  : 'まだ一度も届いていません'}
            </dd>
            {state.status === 'running' && state.nextAdvanceAt && (
              <>
                <dt>次の進行の予定</dt>
                <dd>{dateTime(state.nextAdvanceAt)}</dd>
              </>
            )}
            {state.status === 'waiting' && state.phaseDeadline && (
              <>
                <dt>手続きの締め切り</dt>
                <dd>{dateTime(state.phaseDeadline)}</dd>
              </>
            )}
            <dt>呼び出しの間隔</dt>
            <dd>
              {TICK_EVERY_MINUTES}分ごと（Supabase の cron の <code>online-turn</code>）
            </dd>
          </dl>
        </>
      )}
      <div className="online-actions">
        <button type="button" disabled={loading} onClick={load}>
          点検し直す
        </button>
      </div>
      {health?.key === 'silent' && (
        <details className="online-tick-howto" open>
          <summary>直し方</summary>
          <SilentSteps tickUrl={tickUrl} />
        </details>
      )}
      {health?.key === 'overdue' && (
        <details className="online-tick-howto" open>
          <summary>直し方</summary>
          <ol className="online-tick-steps">
            <li>
              Vercel → Deployments で、いちばん新しいデプロイが <b>Ready</b> か確かめます。
            </li>
            <li>
              Ready なら、そのデプロイの Logs で <code>/api/online</code> に赤いエラーが出ていないか見ます。
              出ていれば、その文をそのまま開発の担当へ送ってください。
            </li>
            <li>
              検証モードを入れて「1ターン進める」を1回押し、進むか確かめます（進んだらすぐ外す）。
              手で進むなら、ゲームの処理は無事で、定期の経路だけの問題です。
            </li>
          </ol>
        </details>
      )}
      {health?.key === 'setup' && (
        <details className="online-tick-howto" open>
          <summary>点検の準備（1回だけ）</summary>
          <p>Supabase → SQL Editor で次を流すと、呼び出しが届いた時刻を残せるようになります。</p>
          <Sql label="点検の準備" text={SQL_SETUP} />
        </details>
      )}
      {late && (
        <p className="online-muted">
          直ったあと遅れを取り戻すときは、検証モードを入れて「1ターン進める」を遅れたぶんだけ押し、すぐ外してください。
          予定のターンは「{TURN_MINUTES}分ごとに1ターン、月曜0:45が第1戦」で数えます。
        </p>
      )}
      {/* 止まっていないときも、困ったときの手順は開けるようにしておく */}
      {health && !['silent', 'overdue', 'setup'].includes(health.key) && (
        <details className="online-tick-howto">
          <summary>止まったときの直し方</summary>
          <SilentSteps tickUrl={tickUrl} />
        </details>
      )}
    </section>
  );
}
