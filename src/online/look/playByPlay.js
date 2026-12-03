// ============================================================
// 新しい見た目段3: 打席速報。試合の `plays`（サーバーの `inningPlaysOf`）を
// 1打席ずつの「場面」にして、実況の1行（テロップ）を作る。
//
// ⚠ **表示専用**。行の形はサーバーの `inningPlaysOf`（`server/recordedStats.mjs`）:
//    [打者の番号, 記号, 点, アウト, 塁（その行の後）, 守備位置, 向き, 飛距離, 角度, カウント]
//    5つ目からは打席速報のために足したもの（版20）。10個目のカウント（最後の1球の前。ボール×10＋ストライク）は
//    2026-12-01 から（打球の無い打席は打球の4つが null）。百の位から上はその打席の球数（12-01 夜から）。11個目は三振の行だけ、最後の1球を振ったか（1 空振り・0 見逃し）。前からある試合の行は4つまでなので、
//    その試合は打席速報を出さない（`hasLivePlays`）。打球の4つは打球が前へ飛んだ打席だけ、
//    打席の外の行（「走」「刺」）は塁だけ。
// ⚠ アプリ（`mobile/shared/.../LookPlay.kt`）に写してある。文を変えたら両方を直し、
//    `node mobile/tools/expect-look.mjs > mobile/shared/src/jvmTest/resources/look-expected.json`
//    で期待値を書き出し直す（答え合わせはアプリの `LookTest`）。
// ============================================================

/** 守備位置の番号（1 投手 … 9 ライト）→ 実況の呼び方 */
export const FIELDERS = ['', 'ピッチャー', 'キャッチャー', 'ファースト', 'セカンド', 'サード', 'ショート', 'レフト', 'センター', 'ライト'];
const BASE_NAMES = ['一', '二', '三'];

/** 打席速報を出せる試合か（版20より前の試合は塁と打球の記録が無い） */
export const hasLivePlays = (game) =>
  Object.values(game?.plays || {}).some((rows) => Array.isArray(rows) && rows.some((r) => Array.isArray(r) && r.length >= 5));

/** 半回の鍵（「3t」「3b」）を試合の順に並べる */
function halfKeys(plays) {
  return Object.keys(plays || {})
    .map((key) => ({ key, inning: parseInt(key, 10), half: key.slice(-1) }))
    .filter((k) => Number.isFinite(k.inning) && (k.half === 't' || k.half === 'b'))
    .sort((a, b) => a.inning - b.inning || (a.half === 't' ? -1 : 1));
}

/** 塁の並び（一塁＝1・二塁＝2・三塁＝4 の和）→ 「一・二塁」「満塁」 */
export function basesText(bases) {
  if (!bases) return '走者なし';
  if (bases === 7) return '満塁';
  return `${BASE_NAMES.filter((_, i) => bases & (1 << i)).join('・')}塁`;
}

/** 打球の向き（-45 三塁線 … 0 センター … 45 一塁線）→ 外野の呼び方 */
function fieldOf(dir) {
  if (dir < -11) return 'レフト';
  if (dir > 11) return 'ライト';
  return 'センター';
}
/** 長打の向き（左中間・右中間は間を抜けた打球） */
function gapOf(dir) {
  if (dir <= -26) return 'レフト線';
  if (dir < -8) return '左中間';
  if (dir <= 8) return 'センター';
  if (dir < 26) return '右中間';
  return 'ライト線';
}
export const HOMERS = ['', 'ソロ', 'ツーラン', 'スリーラン', '満塁'];

/**
 * 実況の1行（「レフト前タイムリー」）。`!` が付くのは点が入った・長打のとき。
 * @param scene `liveScenes` の1つ
 */
export function playPhrase(scene) {
  const { code, runs, batted } = scene;
  const pos = batted ? FIELDERS[batted.pos] || '' : '';
  const timely = runs > 0 ? 'タイムリー' : '';
  switch (code) {
    case '本':
      return `${batted ? `${fieldOf(batted.dir)}スタンドへ` : ''}${HOMERS[Math.min(4, runs)] || ''}ホームラン！`;
    case '三':
      return `${batted ? `${gapOf(batted.dir)}への` : ''}${timely}三塁打${runs ? '！' : ''}`;
    case '二':
      return `${batted ? `${gapOf(batted.dir)}への` : ''}${timely}二塁打${runs ? '！' : ''}`;
    case '安':
      if (batted && batted.pos <= 6) return `${pos}への内野安打${runs ? `（${runs}点）` : ''}`;
      return `${batted ? `${fieldOf(batted.dir)}前` : ''}${runs ? 'タイムリー！' : 'ヒット'}`;
    case '四':
      return runs ? '押し出しの四球' : '四球を選ぶ';
    case '死':
      return runs ? '押し出しの死球' : '死球で出塁';
    case '振':
      return '三振';
    case '犠':
      return runs ? 'スクイズ成功！' : '送りバント成功';
    case '併':
      return pos ? `${pos}ゴロ併殺打` : '併殺打';
    case '失':
      return `${pos ? `${pos}の` : ''}失策で出塁${runs ? `（${runs}点）` : ''}`;
    case '走':
      return `走者が進んで${runs}点`;
    case '刺':
      return '走者がアウト';
    default: {
      // 凡退。打球の角度でゴロ・ライナー・フライに分ける
      if (!batted) return '凡退';
      const kind = batted.la < 10 ? 'ゴロ' : batted.la < 25 ? 'ライナー' : 'フライ';
      if (runs && kind === 'フライ') return `${pos}への犠牲フライ`;
      if (runs) return `${pos}${kind}の間に${runs}点`;
      return `${pos}${kind}`;
    }
  }
}

/** 点の動きの1行（「三陸が勝ち越し（5-3）」）。点が入らなければアウトと塁 */
function situationText(scene, short, last) {
  const { team, runs, outs, basesAfter, scoreBefore, score, offense } = scene;
  if (runs > 0) {
    const other = offense === 'home' ? 'away' : 'home';
    const before = scoreBefore[offense] - scoreBefore[other];
    const after = score[offense] - score[other];
    // ⚠ 最後の打席で裏の球団が前に出たらサヨナラ。0-0 から点が入ったら先制
    const turn =
      last && offense === 'home' && after > 0
        ? 'サヨナラ'
        : scoreBefore.home === 0 && scoreBefore.away === 0
          ? '先制'
          : before < 0 && after > 0
            ? '逆転'
            : before === 0 && after > 0
              ? '勝ち越し'
              : before < 0 && after === 0
                ? '同点'
                : '';
    const own = `${score[offense]}-${score[other]}`;
    return `${short(team)}が${runs}点${turn ? `、${turn}` : ''}（${own}）`;
  }
  if (last) return '試合終了';
  if (outs >= 3) return 'チェンジ';
  return `${outs}死${basesAfter == null ? '' : basesText(basesAfter)}`;
}

/**
 * 試合を1打席ずつの場面にする。打席の外の点（暴投など）とアウト（盗塁死など）も1場面にする。
 * @param short 球団の内部名 → 短い表示名
 * @returns `[{ inning, half, team, offense, batter, code, runs, outsBefore, outs, basesAfter,
 *            batted, scoreBefore, score, phrase, situation }]`（`basesAfter` は記録の無い行で null）
 */
/** 記録の投げ方の短い印（`server/recordedStats.mjs` の `pitchFormOf`。`FORM_CODE` と同じ）→ 投げ方 */
const PITCH_FORM_OF_CODE = { OV: 'overhand', SD: 'sidearm', UN: 'submarine' };

/**
 * 守る側の投手の並び（登板の順）と、それぞれが相手にした打者の数。「動きで見る」の投げる手を決める。
 * ⚠ 打席の記録に投手は無い。先発（最初の交代で退いた投手。交代が無ければ投げた1人）から交代の順に並べ、
 *    打者の数（`battersFaced`）ずつ打席に当てる。打者の数が無い古い記録は、先発だけ（並びが分からない）
 * @returns `[{ entry, faced }]`
 */
export function pitcherOrder(game, team) {
  const entries = (game?.teams?.[team] || []).filter((e) => (e?.pitching?.inningsPitched || e?.pitching?.battersFaced || 0) > 0);
  if (!entries.length) return [];
  const byName = (name) => entries.find((e) => e.name === name) || null;
  const changes = (game.pitcherChanges || []).filter((c) => c.team === team);
  const names = changes.length ? [changes[0].out, ...changes.map((c) => c.in)] : [entries[0].name];
  const order = names.map(byName).filter(Boolean);
  if (!order.length) order.push(entries[0]);
  return order.map((entry) => ({ entry, faced: entry.pitching?.battersFaced ?? null }));
}

/** 打席の左右（'L' | 'R'）。両打ちは投手の逆 */
export const batterSide = (entry, throws) =>
  entry?.bats === 'left' ? 'L' : entry?.bats === 'switch' ? (throws === 'L' ? 'R' : 'L') : 'R';

export function liveScenes(game, short = (t) => t) {
  const scenes = [];
  const score = { away: 0, home: 0 };
  // 守る側ごとの、いま投げている投手（打者の数を使い切ったら次へ）
  const mound = Object.fromEntries(
    ['home', 'away'].map((side) => [side, { order: pitcherOrder(game, game?.[side]), at: 0, used: 0 }]),
  );
  // `stay`: 次の投手へ進まない（その半回を終える走塁のアウト。打席が終わっていないので打者の数に入らず、
  //   先発が打者を使い切った後の盗塁死で3アウト目になると、次の回からの救援の場面にされていた。監査 2026-12-02）
  const pitcherFor = (side, stay = false) => {
    const m = mound[side];
    while (!stay && m.at < m.order.length - 1 && m.order[m.at].faced != null && m.used >= m.order[m.at].faced) {
      m.at += 1;
      m.used = 0;
    }
    return m.order[m.at]?.entry || null;
  };
  for (const { key, inning, half } of halfKeys(game?.plays)) {
    const rows = (game.plays[key] || []).filter(Array.isArray);
    const offense = half === 'b' ? 'home' : 'away';
    const team = game[offense];
    const players = game.teams?.[team] || [];
    let outs = 0;
    rows.forEach(([index, code, runs, rowOuts, bases, pos, dir, dist, la, count, swung]) => {
      const before = { ...score };
      score[offense] += Number(runs) || 0;
      const outsBefore = outs;
      outs = Math.min(3, outs + (Number(rowOuts) || 0));
      const player = index == null ? null : players[index] || null;
      // 投げる手と打席の左右（走塁だけの行は打席でないので数えない）
      const defense = offense === 'home' ? 'away' : 'home';
      const running = code === '走' || code === '刺';
      const pitcher = pitcherFor(defense, running && outs >= 3);
      const throws = pitcher?.throws === 'left' ? 'L' : 'R';
      if (!running) mound[defense].used += 1;
      scenes.push({
        pitcherThrows: throws,
        // 投げ方（記録の短い印 → 'overhand' | 'threeQuarter' | 'sidearm' | 'submarine'。記録に無い古い試合・スリークォーターは
        // 書いていないので threeQuarter。「動きで見る」だけが読む。先方 Issue #20）
        pitcherForm: PITCH_FORM_OF_CODE[pitcher?.form] || 'threeQuarter',
        batterBats: batterSide(player, throws),
        inning,
        half,
        team,
        offense,
        // 打順・守備位置（箱の最後の値。途中で退いた人は 0）と試合前の今季成績（`seasonBat`。2026-12-01 から）は
        // 「動きで見る」・打席速報の情報欄（`liveBoard.js`）だけが読む
        batter: player
          ? {
              id: player.id ?? null,
              // 記録の鍵（状況の数字 `situational.js` が試合をまたいで同じ人を見分ける。無い試合は null）
              key: player.key ?? null,
              name: player.name || '',
              order: player.battingOrder || 0,
              position: player.position || null,
              season: Array.isArray(player.seasonBat) ? player.seasonBat : null,
              // その試合の後の今季の本塁打（打った人だけ。記録達成のテロップ「今季20号」。`playCall.js` の `homerNumberOf`）
              seasonHomeruns: Number.isInteger(player.seasonHomeruns) ? player.seasonHomeruns : null,
            }
          : null,
        // 投げている投手と、最後の1球の前のカウント（記録の10個目。2026-12-01 より前の試合は null）。
        // どちらも「動きで見る」・打席速報の情報欄（`liveBoard.js`）だけが読む
        pitcher: pitcher
          ? { id: pitcher.id ?? null, key: pitcher.key ?? null, name: pitcher.name || '', season: Array.isArray(pitcher.seasonPit) ? pitcher.seasonPit : null }
          : null,
        // 三振を振ったか（記録の11個目。無い古い試合は空振り）。三振でなければ null
        swung: code === '振' ? swung !== 0 : null,
        // 10個目は 球数×100＋ボール×10＋ストライク（球数は百の位から上。無い記録は 0）
        count: Number.isInteger(count) && count >= 0 ? { balls: Math.min(3, Math.floor((count % 100) / 10)), strikes: Math.min(2, count % 10) } : null,
        pitches: Number.isInteger(count) && count >= 100 ? Math.floor(count / 100) : null,
        code,
        runs: Number(runs) || 0,
        outsBefore,
        outs,
        // 3つ目のアウトの後は走者なし
        basesAfter: outs >= 3 ? 0 : Number.isInteger(bases) ? bases : null,
        batted: Number.isInteger(pos) ? { pos, dir: Number(dir) || 0, dist: Number(dist) || 0, la: Number(la) || 0 } : null,
        scoreBefore: before,
        score: { ...score },
      });
    });
  }
  scenes.forEach((s, i) => {
    s.phrase = playPhrase(s);
    s.situation = situationText(s, short, i === scenes.length - 1);
  });
  return scenes;
}

/**
 * 送りの並び（全部か見どころだけ。小さい順）での、いまの場面の位置。並びに無ければ、その前でいちばん近いもの
 * （見どころだけにしたとき、いまより前の見どころに留まる）。前に無ければ先頭
 */
export function orderPosition(order, index) {
  let at = 0;
  order.forEach((i, k) => {
    if (i <= index) at = k;
  });
  return at;
}

/** 見どころ（点が入った・長打・併殺）だけの場面の番号 */
export const highlightIndexes = (scenes) =>
  scenes.flatMap((s, i) => (s.runs > 0 || s.code === '本' || s.code === '三' || s.code === '二' || s.code === '併' ? [i] : []));
