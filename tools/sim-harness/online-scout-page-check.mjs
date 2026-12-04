// 新聞の4面「スカウト面」（#25）の検査。
//   ① 長所・課題の印と評価の重さの決め方（`src/online/paper/scoutNotes.js` の表の線どおり。投手と野手・左右・課題なし）
//   ② 注目の行に新しい項目が載る形（`server/proDraft.mjs` の `proWatchList` と同じ関数を通す）
//   ③ 4面は注目のいない日は作られない・古いサーバーの行は評を書かない・同じ日と選手なら同じ文
//   node tools/sim-harness/online-scout-page-check.mjs
import assert from "node:assert/strict";
import {
  SCOUT_LINES,
  scoutNotesOf,
  scoutBand,
  handsOf,
  bestBreaking,
} from "../../src/online/paper/scoutNotes.js";
import { rankOf } from "../../server/proDraft.mjs";
import { paperView } from "../../src/online/paper/paperView.js";
import { buildScoutPage, SCOUT_INDEX } from "../../src/online/paper/scout.js";
import { buildFrontPage } from "../../src/online/paper/frontPage.js";
import { buildNationalPage } from "../../src/online/paper/national.js";
import fs from "node:fs";

const L = SCOUT_LINES;
const pitcher = (pitching, physical = {}) => ({
  position: "pitcher",
  pitching,
  physical,
});
const batter = (batting, physical = {}, fielding = {}, position = "short") => ({
  position,
  batting,
  physical,
  fielding,
});

// ① 表の線どおり
{
  // 速球だけが線を越える投手。課題は制球（線未満でいちばん低い）
  const p = pitcher(
    {
      velocity: L.velo,
      control: L.weak - 1,
      stamina: 60,
      arsenal: [
        { type: "straight", level: 100 },
        { type: "curve", level: 50 },
      ],
    },
    { throws: "left" },
  );
  assert.deepEqual(scoutNotesOf(p), {
    good: [`velo:${L.velo}`],
    weak: "control",
  });
  assert.deepEqual(handsOf(p), { throws: "left" });
  // 線の1つ下は長所にならない
  assert.deepEqual(
    scoutNotesOf(
      pitcher({ velocity: L.velo - 1, control: 60, stamina: 60, arsenal: [] }),
    ).good,
    [],
  );
  // 直球は変化球に数えない
  assert.equal(
    bestBreaking({ arsenal: [{ type: "straight", level: 100 }] }),
    null,
  );
  assert.equal(
    bestBreaking({
      arsenal: [
        { type: "straight", level: 100 },
        { type: "slider", level: 72 },
        { type: "fork", level: 40 },
      ],
    }),
    72,
  );
  // 長所は強い順に2つまで（球速は1kmが能力4つ分）
  const ace = pitcher({
    velocity: 152,
    control: 80,
    stamina: 90,
    arsenal: [{ type: "slider", level: 75 }],
  });
  assert.deepEqual(scoutNotesOf(ace), {
    good: ["velo:152", "stamina"],
    weak: null,
  });
  // 野手: 長所2つ・課題なし・右は書かない
  const b = batter(
    { power: 80, meet: 60, eye: 60, bats: "right" },
    { speed: 85, arm: 60, throws: "right" },
    { defense: 60 },
  );
  assert.deepEqual(scoutNotesOf(b), { good: ["power", "speed"], weak: null });
  assert.deepEqual(handsOf(b), {});
  assert.deepEqual(handsOf(batter({ bats: "switch" })), { bats: "switch" });
  // 野手の課題
  assert.deepEqual(
    scoutNotesOf(
      batter(
        { power: 75, meet: 30, eye: 50 },
        { speed: 50, arm: 50 },
        { defense: 40 },
      ),
    ),
    { good: ["power"], weak: "meet" },
  );
  // 評価の重さ: 線に届かない注目は育成、指名の順位の線（1〜3位＝上位・4〜7位＝中位・育成）
  assert.equal(scoutBand(-3, rankOf), "dev");
  assert.equal(scoutBand(0, rankOf), "dev");
  assert.equal(scoutBand(8, rankOf), "mid");
  assert.equal(scoutBand(53, rankOf), "mid");
  assert.equal(scoutBand(54, rankOf), "top");
  assert.equal(scoutBand(120, rankOf), "top");
}

// ③ 紙面
const R = new URL(
  "../../mobile/shared/src/jvmTest/resources/front/",
  import.meta.url,
);
const read = (n) => JSON.parse(fs.readFileSync(new URL(n, R)));
const base = read("view.json");
const watch = read("scenes.json").watch;
{
  // 注目がいない（古いサーバーで項目が無い・空）日は4面を作らない
  for (const raw of [base, { ...base, proWatch: [] }]) {
    const v = paperView(raw);
    assert.equal(buildScoutPage(v, raw, false), null);
    const local = buildFrontPage(v, raw, null, {});
    assert.equal(local.scoutPage, null);
    assert.ok(!local.index.includes(SCOUT_INDEX));
    assert.equal(buildNationalPage(v, raw, local).scoutPage, null);
  }
  const raw = { ...base, ...watch };
  const v = paperView(raw);
  const local = buildFrontPage(v, raw, null, {});
  const national = buildNationalPage(v, raw, local);
  for (const p of [local, national]) {
    assert.ok(p.scoutPage, "注目がいるのに4面が無い");
    assert.ok(p.index.includes(SCOUT_INDEX));
    assert.equal(p.scoutPage.rows.length, raw.proWatch.length);
  }
  // 地元紙は自球団が先頭、全国紙は評価の重い順（同じなら接触が先）
  const mineFirst = local.scoutPage.rows.findIndex((r) => !r.mine);
  assert.ok(
    local.scoutPage.rows.slice(mineFirst).every((r) => !r.mine),
    "地元紙で自球団の選手が先頭にない",
  );
  const bandRank = { 上位候補: 0, 中位候補: 1, 育成候補: 2 };
  const keys = national.scoutPage.rows.map(
    (r) => (bandRank[r.band] ?? 3) * 10 + (r.hot ? 0 : 1),
  );
  assert.deepEqual(
    keys,
    [...keys].sort((a, b) => a - b),
    "全国紙の並びが評価の重い順でない",
  );
  // 評の元が無い行（古いサーバー）は評を書かない。ある行は2〜3文
  for (const r of local.scoutPage.rows) {
    const src = raw.proWatch.find((w) => w.name === r.name);
    if (src.band == null) assert.equal(r.comment, null);
    else {
      const n = r.comment.split("。").filter(Boolean).length;
      assert.ok(n >= 2 && n <= 4, `評の文の数: ${r.comment}`);
      assert.ok(
        r.comment.includes(src.npb) || src.band === "dev",
        `締めに NPB の球団が無い: ${r.comment}`,
      );
    }
  }
  // 点そのもの・実在のスカウトの名前は出さない（「○○のスカウト」まで）
  assert.ok(!JSON.stringify(local.scoutPage).match(/\d{3}点/));
  // 同じ日・同じ選手なら同じ文（作り直しても同じ）
  assert.deepEqual(buildScoutPage(paperView(raw), raw, false), local.scoutPage);
  // 日が変われば言い回しが変わる選手がいる（毎日同じ文ではない）
  const days = [12, 13, 14, 15, 16, 17].map((day) => {
    const r2 = { ...raw, currentDate: { ...raw.currentDate, day } };
    return buildScoutPage(paperView(r2), r2, false)
      .rows.map((r) => r.comment)
      .join("|");
  });
  assert.ok(new Set(days).size > 1, "日が変わっても評がまったく同じ");
  // 長所の球速の数がそのまま文に出る
  const lefty = local.scoutPage.rows.find((r) => r.position === "左腕");
  assert.ok(lefty && lefty.comment.includes("148km"), "速球の長所が文に無い");
}

console.log("online-scout-page-check: ok");
