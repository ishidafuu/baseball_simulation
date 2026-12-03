// ============================================================
// 「動きで見る」の中継の演出（要望 #17 の2段目）。
//   - 実況の一言（`callOf`）: 結果に合わせた短く勢いのある言い方。型ごとに何通りか持ち、場面で決まった1つを選ぶ
//   - 勝負所（`clutchOf`）: 「同点の8回裏、2死満塁」のような場面の帯
//   - リプレイ（`replayReasonOf`）: 本塁打・勝ち越し・好守のあとにスローで流すか
//   - 記録達成（`homerNumberOf`）: 「今季20号」（3段目）
//   - 試合終了のまとめ（`finalSummaryOf`）: 勝利投手・敗戦投手・セーブ・決勝打・本塁打（3段目）
//
// ⚠ **Web だけ**（「動きで見る」はアプリに写していない）。打席速報の文（`playPhrase`）はアプリの写し元なので
//    触らず、ここに別に置く。
// ⚠ 乱数は使わない（同じ試合を開き直しても同じ言い方になるように、場面から決める）
// ============================================================
import { FIELDER_HOME } from './motionField.js';
import { CONTACT } from './playMotion.js';

/** 場面で決まる 0〜n-1 */
function pick(scene, list) {
  const key = `${scene.inning}${scene.half}:${scene.batter?.name || ''}:${scene.code}:${scene.outsBefore}`;
  let h = 2166136261;
  for (const ch of key) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return list[(h >>> 0) % list.length];
}

const side = (dir) => (dir < -11 ? 'left' : dir > 11 ? 'right' : 'center');
const HIT_THROUGH = {
  left: ['三遊間を抜けた！', 'サードの横を抜けていく！'],
  right: ['一二塁間を抜けた！', 'セカンドの横を破った！'],
  center: ['センター前へ弾き返した！', 'ピッチャーの足元を抜けた！'],
};
const HIT_FLY = {
  left: ['レフトの前に落ちた！', 'レフト前へ運んだ！'],
  right: ['ライトの前に落ちた！', 'ライト前へ運んだ！'],
  center: ['センター前に落ちた！', '詰まりながらもセンター前！'],
};

/**
 * サヨナラか（9回以降の裏で前に出た）。0-0 からの先制（'first'）も含む
 * ⚠ 2026-12-02 監査。'first' を先に返すので、0-0 の9回裏の決勝点が「先制！」「先制ホームラン」と出ていた
 */
export const isWalkOff = (scene, turn = scoreTurn(scene)) =>
  (turn === 'ahead' || turn === 'first') && scene?.half === 'b' && scene.inning >= 9;

/** その場面で先制した・勝ち越した・追いついたか（攻める側から見て。'first' | 'ahead' | 'tie' | null） */
export function scoreTurn(scene) {
  if (!scene?.runs || !scene.scoreBefore || !scene.score) return null;
  const off = scene.offense;
  const def = off === 'home' ? 'away' : 'home';
  const was = scene.scoreBefore[off] - scene.scoreBefore[def];
  const now = scene.score[off] - scene.score[def];
  // 0-0 から先に点を取った
  if (was === 0 && now > 0 && scene.scoreBefore[off] === 0) return 'first';
  if (was <= 0 && now > 0) return 'ahead';
  if (was < 0 && now === 0) return 'tie';
  return null;
}

/**
 * 実況の一言（打った瞬間から結果までの短い言い方）。走塁だけの行・記録の無い行は null
 */
export function callOf(scene) {
  if (!scene) return null;
  const { code, runs, batted } = scene;
  const turn = scoreTurn(scene);
  const walkOff = isWalkOff(scene, turn);
  const tail = walkOff ? 'サヨナラ！' : turn === 'first' ? '先制！' : turn === 'ahead' ? '勝ち越し！' : turn === 'tie' ? '同点！' : runs > 0 ? `${runs}点が入る！` : '';
  const join = (line) => (tail && !line.includes(tail) ? `${line}${tail}` : line);
  switch (code) {
    case '本':
      if (runs >= 4) return join(pick(scene, ['打った！大きい！満塁ホームラン！', 'グランドスラム！走者一掃！']));
      return join(
        pick(scene, ['打った！大きい、大きい…入った！', '完璧にとらえた！そのままスタンドへ！', '行ったー！文句なしの一発！']),
      );
    case '三':
      return join(pick(scene, ['抜けた！打球は転々…三塁へ！', '破った！一気に三塁を陥れる！']));
    case '二':
      return join(pick(scene, ['鋭い当たり！外野の間を破った！', '打球はフェンスまで！二塁へ！']));
    case '安': {
      const dir = side(batted?.dir || 0);
      if (batted && batted.pos <= 6) return join(pick(scene, ['ボテボテ…間に合わない！内野安打！', '一塁へ全力疾走！セーフ！']));
      const line = batted && batted.la < 10 ? pick(scene, HIT_THROUGH[dir]) : pick(scene, HIT_FLY[dir]);
      return join(line);
    }
    case '振':
      return scene.swung === false
        ? pick(scene, ['見逃し三振！手が出ない！', '決まった！見逃し三振！'])
        : pick(scene, ['空振り三振！', 'バットが空を切った！三振！']);
    case '四':
      return join(runs ? '押し出し！四球で1点！' : pick(scene, ['フォアボール。歩かせます', 'よく見ました、フォアボール']));
    case '死':
      return join(runs ? '押し出しのデッドボール！' : '当たった！デッドボール');
    case '犠':
      return join(runs ? 'スクイズ！決まった！' : pick(scene, ['きっちり送りバント', '送りバント、決めました']));
    case '併':
      return pick(scene, ['ゲッツー！一気に2つ！', '併殺！ピンチを切り抜ける！']);
    case '失':
      return join(pick(scene, ['あっと、エラー！', 'ファンブル！生きた！']));
    case '走':
    case '刺':
      return null;
    default: {
      if (!batted) return null;
      if (batted.la >= 25)
        return runs ? join('犠牲フライ！還ってきた！') : pick(scene, ['打ち上げた…捕った！', '高く上がった…アウト！']);
      if (batted.la >= 10) return pick(scene, ['ライナー！…捕った！', '鋭い当たり、しかし正面！']);
      return runs ? join('ゴロの間に1点！') : pick(scene, ['ゴロ、さばいてアウト', '打ち取った！']);
    }
  }
}

/**
 * 勝負所の帯（無ければ null）。点差・回・走者・アウトで決める（打席の前の場面）。
 * - 8回以降で、打つ側が同点か1点差で追っていて、得点圏（二塁・三塁）に走者がいる
 * - 8回以降で、打つ側が追っていて、塁の走者とこの打者が還れば追いつく（同点の走者が打席まで来ている）
 * - 9回以降の同点（サヨナラ・勝ち越しの好機）
 * - 6回以降の満塁で、点差が1点以内
 * ⚠ 出しすぎると帯の意味が無くなる（サンプルの18試合で1試合に数回）
 * @param before 打席の前の塁（ビット: 1=一塁 2=二塁 4=三塁）
 * @returns `{ head: '勝負所' | 'サヨナラの好機', text: '同点の8回裏、2死満塁' }`
 */
export function clutchOf(scene, before) {
  if (!scene?.batter || !scene.scoreBefore) return null;
  const off = scene.offense;
  const def = off === 'home' ? 'away' : 'home';
  const diff = scene.scoreBefore[off] - scene.scoreBefore[def];
  const runners = [1, 2, 4].filter((b) => before & b).length;
  const scoring = (before & 6) !== 0;
  const late = scene.inning >= 8;
  const loaded = runners === 3;
  const walkOff = scene.half === 'b' && scene.inning >= 9 && diff <= 0 && diff + runners + 1 > 0;
  const hit =
    (late && (diff === 0 || diff === -1) && scoring) ||
    (late && diff < 0 && runners + 1 >= -diff && runners > 0) ||
    (scene.inning >= 9 && diff === 0) ||
    (scene.inning >= 6 && loaded && Math.abs(diff) <= 1);
  if (!hit) return null;
  const score = diff === 0 ? '同点の' : diff > 0 ? `${diff}点リードの` : `${-diff}点を追う`;
  const bases =
    runners === 0
      ? '走者なし'
      : loaded
        ? '満塁'
        : `${[1, 2, 4]
            .filter((b) => before & b)
            .map((b) => ({ 1: '一', 2: '二', 4: '三' })[b])
            .join('・')}塁`;
  return {
    head: walkOff ? 'サヨナラの好機' : '勝負所',
    text: `${score}${scene.inning}回${scene.half === 't' ? '表' : '裏'}、${scene.outsBefore}死${bases}`,
  };
}

/** 好守とみなす、野手が守備位置から走って捕った長さ（m）と、そのための速さ（m/秒。全力で走ってぎりぎり） */
export const FINE_PLAY_RUN = 38;
export const FINE_PLAY_SPEED = 8.8;
/**
 * 好守（遠くまで全力で走って打球を捕ってアウトにした）か。`motion` は `motionOf` の結果。
 * ⚠ 飛びつく動き（`dive`）は内野安打・抜けた打球にしか出ない（アウトにならない）ので使えない。
 * ⚠ 長く走っただけでは選ばない（深い外野フライは滞空が長く、ゆっくり追いつく）。追いつくのに全力が要った打球だけ
 *    （サンプルの18試合で20件ほど、1試合に1件くらい）
 */
const finePlay = (scene, motion) => {
  if (['安', '二', '三', '本', '失', '振', '四', '死', '犠', '走', '刺'].includes(scene.code)) return false;
  const main = motion?.main;
  const home = main && FIELDER_HOME[main.fielder];
  if (!home) return false;
  const run = Math.hypot(main.at[0] - home[0], main.at[1] - home[1]);
  return run >= FINE_PLAY_RUN && run / Math.max(0.3, main.t - CONTACT) >= FINE_PLAY_SPEED;
};

/** 本塁打の理由に添える（「サヨナラ」「勝ち越し」のときは、そちらを先に出す） */
const turnLabel = (scene) => {
  const turn = scoreTurn(scene);
  if (isWalkOff(scene, turn)) return 'サヨナラホームラン';
  if (turn === 'ahead') return '勝ち越しホームラン';
  if (turn === 'tie') return '同点ホームラン';
  if (turn === 'first') return '先制ホームラン';
  return null;
};

/**
 * リプレイ（スロー）を流すか。流すなら理由の文字（帯に出す）、流さないなら null。
 * 本塁打・先制・勝ち越し・同点に追いついた打席・好守
 */
export function replayReasonOf(scene, motion) {
  if (!scene) return null;
  if (scene.code === '本') return turnLabel(scene) || 'ホームラン';
  const turn = scoreTurn(scene);
  if (isWalkOff(scene, turn)) return 'サヨナラ';
  if (turn === 'first') return '先制';
  if (turn === 'ahead') return '勝ち越し';
  if (turn === 'tie') return '同点';
  if (finePlay(scene, motion)) return 'ファインプレー';
  return null;
}

/**
 * その本塁打が今季何号か（記録の `seasonHomeruns` はその試合の後の本数なので、この試合でこの後に打った分を引く）。
 * 本塁打でない・記録の無い試合（2026-11 より前・記録を途中から取った年）は null
 */
export function homerNumberOf(scenes, i) {
  const s = scenes?.[i];
  if (s?.code !== '本' || !Number.isInteger(s.batter?.seasonHomeruns)) return null;
  const same = (t) => t.code === '本' && t.offense === s.offense && t.batter && (t.batter.id ?? t.batter.name) === (s.batter.id ?? s.batter.name);
  const later = scenes.slice(i + 1).filter(same).length;
  const n = s.batter.seasonHomeruns - later;
  return n > 0 ? n : null;
}

/** 区切りの号数（10号ごと・1号）。テロップを大きくする */
export const milestoneHomer = (n) => n === 1 || (n > 0 && n % 10 === 0);

/**
 * 試合終了のまとめ。勝ち・負け・セーブの投手と決勝打、本塁打（打った順。号数があれば添える）。
 * @param short 球団の内部名 → 短い表示名
 * @returns `{ winner, rows: [{ label, text }] }`（`winner` は勝った球団の短い名前か null＝引き分け）
 */
export function finalSummaryOf(game, scenes, short = (t) => t) {
  const last = scenes?.[scenes.length - 1];
  if (!last) return null;
  const { away, home } = last.score;
  const winner = away > home ? game.away : home > away ? game.home : null;
  const d = game.decisions || {};
  const rows = [];
  if (d.winningPitcher?.name) rows.push({ label: '勝', text: d.winningPitcher.name });
  if (d.losingPitcher?.name) rows.push({ label: '敗', text: d.losingPitcher.name });
  if (d.savePitcher?.name) rows.push({ label: 'S', text: d.savePitcher.name });
  if (game.winningHit?.name) rows.push({ label: '決勝打', text: game.winningHit.name });
  const homers = scenes.flatMap((s, i) => {
    if (s.code !== '本' || !s.batter) return [];
    const n = homerNumberOf(scenes, i);
    return [`${s.batter.name}${n ? ` ${n}号` : ''}（${short(s.team)}）`];
  });
  if (homers.length) rows.push({ label: '本塁打', text: homers.join('、') });
  return { winner: winner ? short(winner) : null, score: { away, home }, rows };
}
