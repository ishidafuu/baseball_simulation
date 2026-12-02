import React, { useMemo, useState } from "react";
import { POS } from "./api.js";
import { ShowMore } from "./PageNav.jsx";
import { kindOf } from "./playerColumns.js";
import { DEFAULT_WEIGHTS, weightedScore, teamFitRank } from "./tryoutPlan.js";
import { PoolTable, Line } from "./TryoutPlanner.jsx";

// ============================================================
// 手続きの画面の「自由契約の選手」（シーズン中の獲得。先方要望 #18）。
//
// ⚠ 表は**トライアウトの受験者の表と同じ部品**（`PoolTable`。列は `playerColumns.js`）。
//    スマホはトライアウトと同じくカードの行（320px に能力の列が入らない）。
// ⚠ 決めるのはサーバーの次の定期進行（`server/freeAgents.mjs` の `resolveFreeAgents`）。
//    画面は申し込み・取り下げを送るだけ。同じ選手に重なったら前年の順位が下の球団が獲る。
// ⚠ アプリにはまだ無い（申し込みの画面は別のイシューで写す）
// ============================================================

const PAGE = 20;
const MOBILE_PAGE = 12;
const FREE_PICK = {
  header: "獲得",
  add: "申し込む",
  added: () => "申し込み中",
  addAria: (name) => `${name}の獲得を申し込む`,
  dropAria: (name) => `${name}の申し込みを取り下げる`,
};
const YEARS = {
  key: "yearsFree",
  label: "自由契約",
  title:
    "自由契約になって何年目か（解雇は年の終わりなので、次の年のシーズンが1年目）",
  get: (p) => `${p.yearsFree}年目`,
};

/** 押せない理由（無ければ null）。サーバーも同じことを確かめる（`claimFreeAgent`） */
export function freeAgentBlock(fa, player) {
  if (fa.blocked) return "初期メンバーへ入れ替わるまでは申し込めません";
  if (player?.ownRelease) return "自分で解雇した選手は、その年は獲れません";
  if (fa.weekUsed) return "今週はもう1人獲得しています（週に1人まで）";
  if (fa.rosterFull) return "名簿が上限なので獲得できません";
  return null;
}

export default function FreeAgentPanel({
  view,
  busy,
  run,
  command,
  mobile = false,
}) {
  const fa = view.freeAgents;
  const [shown, setShown] = useState(mobile ? MOBILE_PAGE : PAGE);
  const [group, setGroup] = useState("all");
  const roster = view.roster || [];
  const players = useMemo(
    () =>
      [...(fa?.players || [])]
        .map((p) => ({ p, s: weightedScore(p, DEFAULT_WEIGHTS) }))
        .sort((a, b) => b.s - a.s || a.p.id - b.p.id),
    [fa],
  );
  if (!fa) return null;
  const scores = new Map(players.map(({ p, s }) => [p.id, s]));
  const fitOf = (p) => teamFitRank(p, roster, DEFAULT_WEIGHTS);
  const filtered = players
    .map(({ p }) => p)
    .filter((p) => group === "all" || kindOf(p) === group);
  const list = filtered.slice(0, shown);
  const claimed =
    fa.claim != null ? fa.players.find((p) => p.id === fa.claim) : null;
  const wanted = fa.claim != null ? [fa.claim] : [];
  const claim = (id) => run(() => command("freeAgentClaim", { playerId: id }));
  const withdraw = () =>
    run(() => command("freeAgentClaim", { withdraw: true }));
  const blockedOf = (p) => freeAgentBlock(fa, p);
  return (
    <section
      className="online-card online-free-agents"
      aria-label="自由契約の選手"
    >
      <h2>自由契約の選手</h2>
      <p className="online-muted">
        解雇された元プロの選手を、公式戦の間に獲得できます。申し込みは
        <strong>次のターンの進行</strong>で
        まとめて決まり、同じ選手に申し込みが重なったら
        <strong>前年の順位が下の球団</strong>が獲ります。
        結果は「あなたへのお知らせ」に届きます。獲った選手は
        <strong>その年はトレードの価値がありません</strong>
        （CPU球団は対価として数えません）。
      </p>
      <p className="online-free-agent-status">
        今週の獲得 <b>{fa.weekUsed ? 1 : 0}/1</b>
        {" · "}
        {claimed ? (
          <>
            申し込み中: <b>{claimed.name}</b>（{POS[claimed.position] || "?"}）
            <button type="button" disabled={busy} onClick={withdraw}>
              取り下げる
            </button>
          </>
        ) : (
          "申し込みはありません（1人だけ申し込めます。出し直すと差し替え）"
        )}
      </p>
      {fa.players.length === 0 ? (
        <p>いま獲得できる自由契約の選手はいません。</p>
      ) : (
        <>
          <div className="online-actions" role="group" aria-label="投手と野手">
            {[
              ["all", "すべて"],
              ["pitcher", "投手"],
              ["fielder", "野手"],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={group === id}
                className={group === id ? "online-primary" : ""}
                onClick={() => setGroup(id)}
              >
                {label}
              </button>
            ))}
          </div>
          {mobile ? (
            <ul className="online-tryout-list">
              {list.map((p) => {
                const mine = fa.claim === p.id;
                const blocked = blockedOf(p);
                return (
                  <li
                    key={p.id}
                    data-player={p.id}
                    data-wanted={mine || undefined}
                  >
                    <span className="online-tryout-person">
                      <Line
                        player={p}
                        score={scores.get(p.id)}
                        fit={fitOf(p)}
                      />
                      <small> / 自由契約{p.yearsFree}年目</small>
                      {blocked && !mine && (
                        <small className="online-muted"> / {blocked}</small>
                      )}
                    </span>
                    {mine ? (
                      <button
                        type="button"
                        className="online-tryout-negotiating"
                        disabled={busy}
                        onClick={withdraw}
                        aria-label={FREE_PICK.dropAria(p.name)}
                      >
                        申し込み中
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="online-primary online-tryout-negotiate"
                        disabled={busy || !!blocked}
                        title={blocked || undefined}
                        aria-label={FREE_PICK.addAria(p.name)}
                        onClick={() => claim(p.id)}
                      >
                        申し込む
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="online-lineup-scroll">
              {["pitcher", "fielder"].map((kind) => {
                const rows = list.filter((p) => kindOf(p) === kind);
                if (!rows.length) return null;
                return (
                  <PoolTable
                    key={kind}
                    kind={kind}
                    players={rows}
                    withStats={false}
                    scores={scores}
                    fitOf={fitOf}
                    wanted={wanted}
                    busy={busy}
                    limit={Infinity}
                    // ⚠ 申し込みは1人だけ。別の人を押すと差し替え（満員の扱いにしない）
                    onNegotiate={claim}
                    onDrop={withdraw}
                    pick={FREE_PICK}
                    blockedOf={blockedOf}
                    tail={[YEARS]}
                  />
                );
              })}
            </div>
          )}
          <ShowMore
            shown={shown}
            count={filtered.length}
            step={mobile ? MOBILE_PAGE : PAGE}
            setShown={setShown}
          />
        </>
      )}
    </section>
  );
}
