// ============================================================
// 4面「スカウト面」（アプリ `FrontPageScout.kt` の写し）。
// ⚠ 文を変えるときはアプリと両方を直すこと（`kt.js` の先頭）。
//
// いしだ 2026-12-03「どの選手がプロ（NPB）から評価されているか、その選手の**どこが**評価されているかを、
// スカウト評のコメントで読める新聞面が欲しい」。リーグ全体の注目選手（ビューの `proWatch`）を並べ、
// 1人ずつスカウト評（長所→課題→締め）を付ける。評の元（`good`・`weak`・`band`）はサーバーが
// `src/online/paper/scoutNotes.js` の表で付ける。古いサーバー（項目が無い）の行は一覧だけで評は書かない。
// 注目が1人もいない日は面を作らない。
// ============================================================
import { Pen, javaHash, list, obj, int, str } from "./kt.js";
import { dayKey } from "./paperView.js";
import { positionNoun } from "./local.js";

export const SCOUT_SECTION = "NPB スカウト通信";
export const SCOUT_INDEX = "4面 スカウト通信";

const BAND_ORDER = { top: 0, mid: 1, dev: 2 };
const BAND_LABELS = { top: "上位候補", mid: "中位候補", dev: "育成候補" };

/** ビューの `proWatch` の1行（4面の形）。崩れていれば null */
function scoutRow(o) {
  const r = obj(o);
  if (!r) return null;
  const name = str(r.name);
  const npb = str(r.npb);
  if (name == null || npb == null) return null;
  const band = str(r.band);
  return {
    id: int(r.id),
    name,
    team: str(r.team) ?? "",
    npb,
    hot: str(r.level) === "hot",
    pos: str(r.pos),
    age: int(r.age),
    throws: str(r.throws),
    bats: str(r.bats),
    good: list(r.good).filter((x) => typeof x === "string"),
    weak: str(r.weak),
    band: Object.hasOwn(BAND_ORDER, band ?? "") ? band : null,
  };
}

/** 一覧に出す守備位置（投手は「右腕」「左腕」、野手は左打・両打を添える）。分からなければ null */
function positionLabel(r) {
  if (r.pos == null) return null;
  if (r.pos === "pitcher") return r.throws === "left" ? "左腕" : "右腕";
  const noun = positionNoun(r.pos);
  if (r.bats === "left") return `${noun}・左打`;
  if (r.bats === "switch") return `${noun}・両打`;
  return noun;
}

/** 長所の1文（知らない印は null） */
function goodLine(token, pen, salt) {
  const [k, v] = token.split(":");
  switch (k) {
    case "velo": {
      const km = /^\d{1,3}$/.test(v ?? "") ? Number(v) : 0;
      if (km <= 0) return null;
      return km >= 150
        ? pen.pick(
            [
              `最速${km}kmの直球は力強い。`,
              `最速${km}kmの真っすぐはプロでも通用する。`,
              `最速${km}kmの速球で押せるのが最大の武器だ。`,
            ],
            salt,
          )
        : pen.pick(
            [
              `${km}kmの速球に勢いがある。`,
              `${km}kmの真っすぐで打者を押し込む。`,
            ],
            salt,
          );
    }
    case "control":
      return pen.pick(
        [
          "狙ったところへ投げ切る制球力がある。",
          "制球が安定していて、四球で崩れない。",
        ],
        salt,
      );
    case "breaking":
      return pen.pick(
        ["変化球のキレが良く、空振りが取れる。", "決め球の変化球は一級品だ。"],
        salt,
      );
    case "stamina":
      return pen.pick(
        ["長い回を投げ切るスタミナがある。", "球数を重ねても球威が落ちない。"],
        salt,
      );
    case "power":
      return pen.pick(
        [
          "打球の速さはリーグで頭一つ抜けている。",
          "逆方向にも放り込める長打力が魅力だ。",
        ],
        salt,
      );
    case "meet":
      return pen.pick(
        [
          "バットコントロールが巧みで、簡単には三振しない。",
          "どんな球にも合わせる確実性がある。",
        ],
        salt,
      );
    case "eye":
      return pen.pick(
        [
          "選球眼が良く、ボール球に手を出さない。",
          "球をじっくり見極められる。",
        ],
        salt,
      );
    case "speed":
      return pen.pick(
        ["足の速さは一級品だ。", "一塁までの速さが目を引く。"],
        salt,
      );
    case "defense":
      return pen.pick(
        ["守備範囲が広く、守りで計算が立つ。", "グラブさばきが柔らかい。"],
        salt,
      );
    case "arm":
      return pen.pick(
        ["強肩で、送球の強さが光る。", "肩の強さはプロでも上位だ。"],
        salt,
      );
    default:
      return null;
  }
}

/** 課題の1文（知らない印は null） */
function weakLine(k, pen, salt) {
  switch (k) {
    case "control":
      return pen.pick(
        ["制球にばらつきがあるのが課題だ。", "四球を減らせるかが鍵になる。"],
        salt,
      );
    case "breaking":
      return pen.pick(
        ["変化球の精度はまだ物足りない。", "決め球になる変化球が欲しい。"],
        salt,
      );
    case "stamina":
      return pen.pick(
        ["スタミナには不安が残る。", "長い回を投げる体力はこれから。"],
        salt,
      );
    case "meet":
      return pen.pick(["確実性はまだ低い。", "三振の多さが課題だ。"], salt);
    case "power":
      return pen.pick(["力強さはまだ足りない。", "長打は多くない。"], salt);
    case "eye":
      return pen.pick(
        ["早打ちで、ボール球に手を出しがちだ。", "球の見極めが課題だ。"],
        salt,
      );
    case "defense":
      return pen.pick(["守備は粗い。", "守りには課題が残る。"], salt);
    case "speed":
      return pen.pick(["足は速くない。", "走塁は平凡だ。"], salt);
    case "arm":
      return pen.pick(
        ["肩の強さは物足りない。", "送球の弱さが気になる。"],
        salt,
      );
    default:
      return null;
  }
}

/** 締めの1文（評価の重さで。NPB 球団の略称まで。実在のスカウトの名前は出さない） */
function closeLine(r, pen, salt, hasWeak) {
  const npb = r.npb;
  switch (r.band) {
    case "top":
      return hasWeak
        ? pen.pick(
            [
              `それでも${npb}のスカウトは「上位で消える選手」と言い切る。`,
              `それを差し引いても、${npb}は上位指名の候補に挙げている。`,
            ],
            salt,
          )
        : pen.pick(
            [
              `${npb}のスカウトは「上位で消える選手」と言い切る。`,
              `${npb}は上位指名の候補に挙げている。`,
            ],
            salt,
          );
    case "mid":
      return pen.pick(
        [
          `${npb}のスカウトは「中位で獲れれば面白い」と話す。`,
          `${npb}は中位指名の候補にリストアップした。`,
        ],
        salt,
      );
    default:
      return pen.pick(
        [
          `${npb}のスカウトは「育成からでも欲しい素材」と話す。`,
          `育成枠での指名も視野に入る。${npb}がもう一段の成長を待っている。`,
        ],
        salt,
      );
  }
}

/** 1人のスカウト評（2〜3文）。評の元が無い（古いサーバー）・長所が読めない行は null */
function scoutComment(r, base) {
  if (r.band == null) return null;
  const pen = new Pen((Math.imul(base, 31) + javaHash(r.name)) | 0);
  const goods = r.good
    .map((g, i) => goodLine(g, pen, 70 + i))
    .filter((x) => x != null);
  const weak = r.weak != null ? weakLine(r.weak, pen, 72) : null;
  const first =
    goods[0] ??
    pen.pick(
      ["素材の良さを買われている。", "伸びしろの大きさが評価されている。"],
      73,
    );
  const second = weak ?? goods[1] ?? null;
  return [first, second, closeLine(r, pen, 74, weak != null)]
    .filter((x) => x != null)
    .join("");
}

/**
 * 4面。注目が1人もいない（または `proWatch` の無い古いサーバー）ときは null。
 * @param national 全国紙（リーグ全体の番付として扱う）。地元紙は自球団の選手を先頭に
 */
export function buildScoutPage(view, raw, national) {
  const rows = list(raw?.proWatch).map(scoutRow).filter(Boolean);
  if (!rows.length) return null;
  const team = view.teamName ?? "";
  const me = view.teamShort(team);
  const date = view.currentDate;
  const base = dayKey(view.year ?? 0, date?.month ?? 0, date?.day ?? 0);
  const pen = new Pen(base + (national ? 11 : 5));
  // 評価の重い順（同じなら接触が先、その次は元の並び＝点の高い順）。地元紙は自球団の選手を先頭に
  const order = (r) =>
    (national || r.team !== team ? 1 : 0) * 100 +
    (BAND_ORDER[r.band] ?? 3) * 10 +
    (r.hot ? 0 : 1);
  const sorted = rows
    .map((r, i) => [r, i])
    .sort((a, b) => order(a[0]) - order(b[0]) || a[1] - b[1])
    .map(([r]) => r);
  const hot = rows.filter((r) => r.hot).length;
  const npbs = new Set(rows.map((r) => r.npb)).size;
  const ours = rows.filter((r) => r.team === team);
  const lead = sorted[0];
  let headline;
  if (!national && ours.length) {
    const o = ours[0];
    headline =
      ours.length >= 2
        ? pen.pick(
            [
              `${me}から${ours.length}人 プロの目`,
              `${me}勢${ours.length}人にNPBが熱視線`,
            ],
            80,
          )
        : o.hot
          ? pen.pick(
              [`${o.npb}、${me}の${o.name}に本腰`, `${o.name}に${o.npb}が接触`],
              81,
            )
          : pen.pick(
              [
                `${o.npb}が${me}の${o.name}を追う`,
                `${me}の${o.name}にスカウトの目`,
              ],
              82,
            );
  } else if (hot >= 2)
    headline = pen.pick(
      [
        `${hot}人に指名の気配 NPB${npbs}球団が動く`,
        `ドラフト戦線 接触は${hot}人`,
      ],
      83,
    );
  else if (hot === 1) {
    const h = rows.find((r) => r.hot);
    headline = pen.pick(
      [
        `${h.npb}、${view.teamShort(h.team)}の${h.name}に接触`,
        `${h.name}（${view.teamShort(h.team)}）に${h.npb}が本腰`,
      ],
      84,
    );
  } else
    headline = pen.pick(
      [
        `NPB${npbs}球団が視察 注目は${rows.length}人`,
        `スカウト${npbs}球団、独立リーグへ`,
      ],
      85,
    );
  const leadText =
    `このリーグでプロが追う選手は${rows.length}人` +
    (hot > 0 ? `、うち接触は${hot}人。` : "。") +
    (!national && ours.length
      ? `${me}からは${ours.length}人が名を連ねる。`
      : "") +
    (lead.band === "top"
      ? `中でも${view.teamShort(lead.team)}の${lead.name}は上位指名の声も上がる。`
      : "");
  return {
    section: SCOUT_SECTION,
    headline,
    lead: leadText,
    rows: sorted.map((r) => ({
      id: r.id,
      teamName: r.team,
      name: r.name,
      team: view.teamShort(r.team),
      age: r.age,
      position: positionLabel(r),
      npb: r.npb,
      hot: r.hot,
      band: r.band != null ? BAND_LABELS[r.band] : null,
      mine: r.team === team,
      comment: scoutComment(r, base),
    })),
  };
}
