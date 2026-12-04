// ============================================================
// スカウト評の元（いしだ 2026-12-03「どの選手がプロから評価されているか、どこが評価されているかを
// スカウト評のコメントで読める新聞面が欲しい」。新聞の4面「スカウト面」）。
//
// サーバーが NPB の注目選手（`server/proDraft.mjs` の `proWatchList`）の行に、長所・課題の**印**と
// 評価の重さを足す。文にはしない（文は新聞の側で Web とアプリが同じ型から作る。`scout.js`・アプリの `FrontPageScout.kt`）。
// ⚠ 線はこの表だけ。新聞の「光る能力の一言」（`local.js` の `scoutTrait`・アプリの `FrontPageLocal.kt`）も
//    同じ線を使う（アプリは数を写してある。変えたら `FrontPageLocal.kt` の `scoutTrait` も直す）。
// ⚠ 見え方だけ。誰が指名されるか・指名の点は変えない。
// ============================================================

/** 長所・課題の線（能力は 0〜100、球速は km） */
export const SCOUT_LINES = {
  /** 速球（これ以上で長所。`velo:148` のように球速を付ける） */
  velo: 147,
  /** 「最速○km」と書く球速 */
  veloTop: 150,
  control: 75,
  /** 変化球（いちばん良い変化球の出来） */
  breaking: 70,
  stamina: 80,
  power: 70,
  meet: 75,
  eye: 75,
  speed: 80,
  defense: 70,
  arm: 75,
  /** 課題（これ未満。いちばん低いもの1つ） */
  weak: 45,
};

/** 長所の強さをそろえる重み（線を越えた分×重み。球速は1kmが能力4つ分） */
const WEIGHT = {
  velo: 4,
  control: 1,
  breaking: 1,
  stamina: 0.6,
  power: 1,
  meet: 1,
  eye: 0.8,
  speed: 1,
  defense: 0.9,
  arm: 0.8,
};

/** 課題として見る所（投手と野手） */
const PITCHER_WEAK = ["control", "breaking", "stamina"];
const BATTER_WEAK = ["meet", "power", "eye", "defense", "speed", "arm"];

const n = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** いちばん良い変化球（直球を除く）の出来。持っていなければ null */
export function bestBreaking(pitching) {
  const levels = (Array.isArray(pitching?.arsenal) ? pitching.arsenal : [])
    .filter((p) => p && p.type !== "straight")
    .map((p) => n(p.level))
    .filter((v) => v != null);
  return levels.length ? Math.max(...levels) : null;
}

/** 選手の能力から、見る所ごとの値（無い所は null） */
function abilities(player) {
  if (player?.position === "pitcher") {
    return {
      velo: n(player.pitching?.velocity),
      control: n(player.pitching?.control),
      breaking: bestBreaking(player.pitching),
      stamina: n(player.pitching?.stamina),
    };
  }
  return {
    power: n(player?.batting?.power),
    meet: n(player?.batting?.meet),
    eye: n(player?.batting?.eye),
    speed: n(player?.physical?.speed),
    defense: n(player?.fielding?.defense),
    arm: n(player?.physical?.arm),
  };
}

/**
 * 長所（強い順に最大2つ）と課題（1つまで）の印。
 * 長所は `velo:148` のように球速を付ける（ほかは名前だけ）。課題は線（`SCOUT_LINES.weak`）未満でいちばん低い所。
 * @returns {{ good: string[], weak: string|null }}
 */
export function scoutNotesOf(player) {
  const a = abilities(player);
  const good = Object.entries(a)
    .filter(([k, v]) => v != null && v >= SCOUT_LINES[k])
    .map(([k, v]) => ({ k, v, s: (v - SCOUT_LINES[k] + 1) * WEIGHT[k] }))
    // 強い順（同じなら表の順）
    .sort((x, y) => y.s - x.s)
    .slice(0, 2)
    .map(({ k, v }) => (k === "velo" ? `velo:${v}` : k));
  const pool = player?.position === "pitcher" ? PITCHER_WEAK : BATTER_WEAK;
  let weak = null;
  let low = SCOUT_LINES.weak;
  for (const k of pool) {
    const v = a[k];
    if (v != null && v < low) {
      weak = k;
      low = v;
    }
  }
  return { good, weak };
}

/**
 * 評価の重さ（上位・中位・育成候補）。指名の順位（`server/proDraft.mjs` の `rankOf`）と同じ物差しで、
 * 線との差（`margin`）から決める。線に届いていない注目は育成候補。
 * @param rankOf 線との差 → `{ round, ikusei }`
 */
export function scoutBand(margin, rankOf) {
  if (!(margin >= 0)) return "dev";
  const r = rankOf(margin);
  if (!r || r.ikusei) return "dev";
  return r.round <= 3 ? "top" : "mid";
}

/** 左右（投手は投げる手、野手は打つ側。右は書かない。試合の記録の利き手と同じ考え方） */
export function handsOf(player) {
  if (player?.position === "pitcher") {
    const t = player.physical?.throws;
    return t && t !== "right" ? { throws: t } : {};
  }
  const b = player?.batting?.bats;
  return b && b !== "right" ? { bats: b } : {};
}
