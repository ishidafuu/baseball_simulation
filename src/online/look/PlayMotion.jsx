// ============================================================
// 新しい見た目: 「動きで見る」の絵。夜の球場で、選手と球を `playMotion.js` の軌跡どおりに動かす。
//
// ここは canvas と時計だけ。中身は別の所が決める:
//   どこへ・いつ = `playMotion.js`、カメラ = `motionCamera.js`、姿勢 = `motionPose.js`、
//   1コマの絵 = `motionPaint.js`（人 `motionFigure.js`・球場 `motionStadium.js`）
//
// ⚠ 入のときだけ出す（呼ぶ側の `LivePlays` が見る）。動きを減らす設定の端末では結果の絵を1枚だけ出す。
// ⚠ 速さ・窓の幅が変わっても、場面は頭に戻さない（時計を `clock` に持つ）。頭に戻すのは `replayKey` だけ。
// ============================================================
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { teamLook, NEUTRAL_LOOK } from './teamLook.js';
import { stadiumScene } from './sceneArt.js';
import { makeStage, stadiumOf, paintFrame } from './motionPaint.js';
import { VIEW_W, VIEW_H, replayWindow } from './motionCamera.js';
import { teamCity, teamShort } from '../gameText.js';

/** 絵の中で使う字（`look.css` の @font-face。canvas は使うだけでは読みにいかないので先に読む） */
const FONTS = ['900 24px LookHead', '700 12px LookJP', '700 12px LookNum', '400 12px LookGraduate'];
/** 字を待つ長さ。過ぎたら端末の字で描きはじめ、読めたら描き直す */
const FONT_WAIT_MS = 1200;
// 0 待っている・1 待ちきれず端末の字・2 読めた
let fontState = 0;

function useMotionFonts() {
  const [state, setState] = useState(fontState);
  useEffect(() => {
    if (fontState === 2) return undefined;
    let live = true;
    const set = (v) => {
      fontState = Math.max(fontState, v);
      if (live) setState(fontState);
    };
    const timer = setTimeout(() => set(1), FONT_WAIT_MS);
    const loads = document.fonts?.load ? Promise.all(FONTS.map((f) => document.fonts.load(f, 'ホームラン0'))) : Promise.resolve();
    loads.then(
      () => set(2),
      () => set(1),
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, []);
  return state;
}

/**
 * 「動きで見る」の絵。
 * @param game 試合（本拠地・相手の球団）
 * @param scene `liveScenes` の1つ
 * @param before その場面の前の塁
 * @param speed 1 か 2
 * @param replayKey 変えると頭から
 * @param onDone 動きが終わったとき
 */
// リプレイ（スロー）の速さ
const REPLAY_SPEED = 0.4;
// 打席と打席のつなぎ: 前の打席の最後の絵を、この秒数かけて次の絵へ溶かす（急に切り替わらないように。先方 Issue #21）
const CROSSFADE = 0.45;

/**
 * @param replay リプレイ（スロー）で流すなら理由の文字（「ホームラン」など）。`replayWindow` の区間だけを、
 *   寄ったカメラ（`replayTrack`）でゆっくり流す。null ならふだんの動き
 */
export default function PlayMotion({ game, scene, before, runners = null, speed = 1, replayKey = 0, replay = null, onDone }) {
  const canvasRef = useRef(null);
  const fonts = useMotionFonts();
  const home = teamLook(game.home) || NEUTRAL_LOOK;
  const away = teamLook(game.away) || NEUTRAL_LOOK;
  const homeName = teamShort(game.home);
  const awayName = teamShort(game.away);
  // ⚠ 景色（海・山）は略称でなく土地の名前で決める（今日の一戦の札と同じ景色にする。名前を付け替えた球団は略称が土地と違う）
  const homeCity = teamCity(game.home);
  // 背番号（打者と、塁にいた走者。塁の番号 → 背番号。サーバーがいまの名簿から添える `game.numbers`。先方 Issue #21）
  const numbers = useMemo(() => {
    const of = (p) => (p?.id != null ? (game.numbers?.[p.id] ?? null) : null);
    return [of(scene.batter), of(runners?.[1]), of(runners?.[2]), of(runners?.[3])];
  }, [game.numbers, scene.batter, runners]);
  const stage = useMemo(
    () => makeStage({ scene, before, home, away, names: { home: homeName, away: awayName }, numbers }),
    [scene, before, home, away, homeName, awayName, numbers],
  );
  // 絵の幅（画素）。窓の幅に合わせる
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const measure = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      setWidth(Math.max(320, Math.round(canvas.clientWidth * dpr)));
    };
    measure();
    if (!window.ResizeObserver) return undefined;
    const observer = new window.ResizeObserver(measure);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const clock = useRef({ stage: null, replay: -1, t: 0, done: false });
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    // ⚠ 描けないとき（2D の絵が使えない・球場の絵が作れない）も「終わった」と伝える。
    //    伝えないと、自動で次へ進まず結果の文字も出ないまま止まる
    if (canvas && !ctx) {
      doneRef.current?.();
      return undefined;
    }
    if (!ctx || !width || !fonts) return undefined;
    // 球場の絵は、いちばん寄った時（2.8倍）でもぼけない細かさで1度だけ描く
    const scale = Math.min(4, Math.max(2, Math.ceil((width / VIEW_W) * 2.2)));
    const stadium = stadiumOf({ home, away, scene: stadiumScene(homeCity), scale, tag: fonts });
    if (!stadium) {
      doneRef.current?.();
      return undefined;
    }
    const height = Math.round((width * VIEW_H) / VIEW_W);
    const { motion } = stage;
    const [from, to] = replay ? replayWindow(motion) : [0, motion.duration];
    const fresh = clock.current.stage !== stage || clock.current.replay !== replayKey || clock.current.slow !== replay;
    // 前の打席（・前のリプレイ）の最後の絵を写しておく（大きさが変わるときは写さない）
    let fadeFrom = null;
    if (fresh && clock.current.stage && canvas.width === width && canvas.height === height) {
      fadeFrom = document.createElement('canvas');
      fadeFrom.width = width;
      fadeFrom.height = height;
      fadeFrom.getContext('2d')?.drawImage(canvas, 0, 0);
    }
    const resized = canvas.width !== width || canvas.height !== height;
    if (resized) {
      canvas.width = width;
      canvas.height = height;
    }
    if (fresh) clock.current = { stage, replay: replayKey, slow: replay, t: from, done: false, fadeFrom };
    // ⚠ 溶かしている途中で大きさが変わったら（窓の大きさ・スマホの向き）、前の絵は古い大きさなので捨てる。
    //    残すと左上にずれた絵が重なる（監査 2026-12-03）
    else if (resized) clock.current.fadeFrom = null;
    const c = clock.current;
    const paint = (t) => {
      paintFrame(ctx, stage, stadium, t, width, { replay });
      // 前の絵を重ねて薄くしていく（動きの時間で数えるので、×2 のときは速く溶ける）
      const k = c.fadeFrom ? 1 - (t - from) / CROSSFADE : 0;
      if (k > 0) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = k * k;
        ctx.drawImage(c.fadeFrom, 0, 0);
        ctx.restore();
      } else c.fadeFrom = null;
    };
    const finish = () => {
      if (c.done) return;
      c.done = true;
      doneRef.current?.();
    };
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      // 動かさない: 結果の文字が出ている所を1枚（溶かすつなぎもしない）
      c.fadeFrom = null;
      const last = motion.marks[motion.marks.length - 1];
      // ⚠ リプレイも流さない（同じ絵になるので、すぐ終わったことにする）
      paint(last ? Math.min(motion.duration, last.t + 0.6) : motion.duration);
      finish();
      return undefined;
    }
    let frame = 0;
    let prev = null;
    const tick = (now) => {
      // 1コマで進むのは最大0.1秒（タブを離れていた間のぶんを飛ばさない）
      const rate = speedRef.current * (replay ? REPLAY_SPEED : 1);
      if (prev != null) c.t = Math.min(to, c.t + Math.min(0.1, (now - prev) / 1000) * rate);
      prev = now;
      paint(c.t);
      if (c.t >= to) {
        finish();
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [stage, home, away, homeCity, width, fonts, replayKey, replay]);
  return (
    <canvas
      ref={canvasRef}
      className="online-motion-canvas"
      width={VIEW_W}
      height={VIEW_H}
      role="img"
      aria-label={`動きで見る${replay ? '（リプレイ）' : ''}: ${scene.batter?.name || ''} ${scene.phrase || ''}`}
      data-replay={replay ? 'on' : undefined}
    />
  );
}
