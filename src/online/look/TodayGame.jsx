// ============================================================
// 新しい見た目 段3: ホームの頭の「今日の一戦」の札（PC）。
// 背景は本拠地の球場の夜景（`sceneArt.js` の `stadiumArt`。照明・旗・フェンスは本拠地の球団の色、
// 後ろの景色は土地で海か山、客の入りは順位と連勝で変わる。どれも見た目だけ）。
//
// ⚠ **切のときは何も出さない**（ホームは今までと同じ）。
// ⚠ 中身はビューの `nextGames`（先発予定つき。`server/leagueBoard.mjs` の `withStarters`）と順位表。
//    今日の試合が無い日（休養日・手続きの日）は次の試合を「次の一戦」として出す。
// ⚠ アプリの試合タブにも同じ札がある（`mobile/androidApp/.../LookScenes.kt` の `TodayGameCard`）。文を変えたら両方を直す。
//    札の作り（札1枚の中身が切り替わる）はアプリも同じ（`LookScenes.kt`。1901f088 から）。
// ⚠ 縦は詰めてある（先方要望 #8「縦幅を縮めて視認性を高めて」）。球団は横並び（マーク・名前・順位）、
//    ひとことは VS の下、「スタメンを見る」は見出しの右。
// ⚠ **札は1枚で、中身が 自分の試合 → 同じ日のほかの試合 → … と数秒ごとに切り替わる**
//    （いしだ 2026-11-28「切り替わるところにチーム名と先発が出ているのに、上の自分のチームと対戦相手、
//    予告先発が被ってますよね。自分の試合のところを切り替わってほしい」）。
//    前は札の下に、ほかの試合を小さい札で重ねてめくっていた（先方要望 #8）が、球団と先発を2回並べていた。
//    - 球場の絵もその試合の本拠地に替わる（客の入りは `homeCrowd`）
//    - 先発は顔と今季成績まで、ほかの試合も出す（2026-12-01 いしだ「自チーム以外の対戦カードの先発投手成績も表示して」。
//      成績はビューの `upcoming` に重ねてある）。ひとこと・「スタメンを見る」は自分の試合だけ
//    - 乗せている間（マウス・フォーカス）は止める。下の点を押すとその試合へ
//    - 切り替わるときは前の1枚を上に重ねて上へめくる（2026-12-01 いしだ「もっとカードをめくったような挙動に」。`Page` の `leaving`）
// ⚠ 球団（マーク・名前）は**中央の VS に寄せる**（2026-11-28「中心のVSから離れて見ずらい」。`look.css`）。
// ============================================================
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PlayerFace, StadiumBackdrop, TeamMark } from './Art.jsx';
import { homeCrowd, otherGameCards, otherStarters, todayGameCard } from './todayGame.js';
import { teamLook } from './teamLook.js';
import { teamLabel } from '../gameText.js';

/** 札の中身を切り替える間隔（ミリ秒） */
export const OTHER_GAMES_MS = 4000;

function Side({ side, right }) {
  return (
    <div className={`online-today-side${right ? ' is-right' : ''}`}>
      {/* ⚠ マークは 72（前は 56。いしだ 2026-11-29「チーム名と球団ロゴを大きく」） */}
      <TeamMark team={side.team} size={72} className="online-today-mark" />
      <div>
        <strong>{teamLabel(side.team)}</strong>
        <small>{side.record}</small>
      </div>
    </div>
  );
}

function StarterCard({ side, right }) {
  const s = side.starter;
  return (
    <div className={`online-today-starter${right ? ' is-right' : ''}`} style={{ '--side-c': side.color }}>
      {/* ⚠ 顔は選手が分かるときだけ（`id`）。古いサーバーのほかの試合は名前しか無いので出さない
          （名前から顔を作ると、同じ投手がほかの画面と違う顔になる） */}
      {s?.id != null ? <PlayerFace player={s} team={side.team} size={40} /> : null}
      <div>
        <small>{s?.mark || '先発'}</small>
        <strong>{s?.name || '未定'}</strong>
        {/* ⚠ 成績の行は無くても場所を取る（`\u00a0`）。切り替わるたびに札の高さが変わると、
            下の画面が数秒ごとに上下に揺れる（ほかの試合は名前しか無いので、空けないと 217px ⇄ 181px） */}
        <span>{s?.line || '\u00a0'}</span>
      </div>
    </div>
  );
}

/** ほかの試合の1枚を、札の形（左がビジター・右が本拠地）にそろえる */
function otherSlide(view, card, g) {
  // ⚠ 先発は顔と今季成績まで（`otherStarters`。2026-12-01 いしだ「自チーム以外の対戦カードの先発投手成績も表示して」）
  const starters = otherStarters(view, g);
  const side = (team, record, starter) => ({
    team,
    record,
    color: teamLook(team)?.c2 || '#94a3b8',
    starter,
  });
  return {
    key: g.id ?? `${g.away}-${g.home}`,
    own: false,
    title: 'ほかの試合',
    when: card.when,
    place: g.city ? `${g.city}` : '',
    home: g.home,
    city: g.city,
    crowd: homeCrowd(view, g.home),
    note: '',
    left: side(g.away, g.awayRecord, starters.away),
    right: side(g.home, g.homeRecord, starters.home),
    label: `${teamLabel(g.away)}対${teamLabel(g.home)}`,
  };
}

/**
 * 札の1枚（球場の絵・見出し・球団・先発）。切り替えのときは、前の1枚を上に重ねてめくる（`leaving`）。
 * ⚠ めくっている1枚は飾り（`aria-hidden`・押せない）。下の今の1枚が本物
 */
function Page({ slide, onLineup, leaving = false, onLeft, children }) {
  return (
    <div
      className={`online-today-page${leaving ? ' is-leaving' : ''}`}
      aria-hidden={leaving || undefined}
      inert={leaving ? '' : undefined}
      onAnimationEnd={leaving ? (e) => e.target === e.currentTarget && onLeft?.() : undefined}
    >
      <StadiumBackdrop team={slide.home} city={slide.city} crowd={slide.crowd} />
      <header>
        <strong>
          {slide.title}　{slide.when}
        </strong>
        <span>{slide.place}</span>
        {onLineup &&
          (slide.own && !leaving ? (
            <button type="button" className="online-today-cta" onClick={onLineup}>
              スタメンを見る ›
            </button>
          ) : (
            // ほかの試合では押せない形で場所だけ取る（見出しの高さをそろえる。成績の行と同じ理由）
            <button
              type="button"
              className={`online-today-cta${slide.own ? '' : ' is-empty'}`}
              tabIndex={-1}
              aria-hidden="true"
              disabled
            >
              スタメンを見る ›
            </button>
          ))}
      </header>
      <div className="online-today-vs">
        <Side side={slide.left} />
        <div className="online-today-mid">
          <b aria-hidden="true">VS</b>
          {/* ひとことも無いときは場所だけ取る（高さをそろえる。上の成績の行と同じ理由） */}
          {slide.note ? (
            <p className="online-today-note">{slide.note}</p>
          ) : (
            <p className="online-today-note is-empty" aria-hidden="true">
              {'\u00a0'}
            </p>
          )}
        </div>
        <Side side={slide.right} right />
      </div>
      <div className="online-today-starters">
        <StarterCard side={slide.left} />
        <StarterCard side={slide.right} right />
      </div>
      {children}
    </div>
  );
}

const reducedMotion = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export default function TodayGame({ view, onLineup }) {
  const card = useMemo(() => todayGameCard(view), [view]);
  // 1枚目は自分の試合、続けて同じ日のほかの試合
  const slides = useMemo(() => {
    if (!card) return [];
    const own = {
      key: 'own',
      own: true,
      title: card.title,
      when: card.when,
      place: card.place,
      home: card.home,
      city: card.city,
      crowd: card.crowd,
      note: card.note,
      left: card.own,
      right: card.foe,
      label: card.title,
    };
    return [own, ...otherGameCards(view).map((g) => otherSlide(view, card, g))];
  }, [card, view]);
  const [index, setIndex] = useState(0);
  // ⚠ 自分の試合が替わったら（日が進んだ）1枚目＝自分の試合から見せる。前の日の続きの番号のまま
  //    ほかの試合が出た状態で始まっていた（監査18）
  // ⚠ 描く間に戻す（監査 2026-12-02）。描いた後（`useEffect`）に戻すと、前の日の番号のまま下のめくりが
  //    先に走り、ほかの試合の札が1コマ見えてから自分の試合へもう一度めくれていた
  const gameKey = card ? `${card.when}|${card.title}` : '';
  const [seenGame, setSeenGame] = useState(gameKey);
  if (seenGame !== gameKey) {
    setSeenGame(gameKey);
    setIndex(0);
  }
  const [paused, setPaused] = useState(false);
  const count = slides.length;
  const at = count ? index % count : 0;
  // ⚠ **札をめくる**（2026-12-01 いしだ「もっとカードをめくったような挙動にしてほしい」）。前は中身が薄く入れ替わる
  //    だけだった。切り替わったら、前の1枚を上に重ねて上へめくり上げ（`look.css` の `online-today-flip`）、下から次の1枚を見せる。
  //    ⚠ 描いた直後（`useLayoutEffect`）に重ねる。後（`useEffect`）だと次の1枚が一瞬見えてからめくれる
  const [leaving, setLeaving] = useState(null);
  const shown = useRef(null);
  const current = slides[at] || null;
  useLayoutEffect(() => {
    const prev = shown.current;
    shown.current = current;
    if (prev && current && prev.key !== current.key && !reducedMotion()) setLeaving({ ...prev, flipKey: `${prev.key}>${current.key}` });
  }, [current?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  // ⚠ 1枚ごとに数え直す（点を押したら、そこから OTHER_GAMES_MS 待つ。間隔の途中で押すとすぐ次へ進んでいた）
  useEffect(() => {
    if (paused || count < 2) return undefined;
    const timer = setTimeout(() => setIndex((i) => (i + 1) % count), OTHER_GAMES_MS);
    return () => clearTimeout(timer);
  }, [paused, count, index]);
  if (!card) return null;
  const slide = slides[at];
  return (
    <section
      className={`online-today-game${slide.own ? '' : ' is-other'}${count > 1 ? ' is-stack' : ''}`}
      aria-label={slide.label}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <Page slide={slide} onLineup={onLineup}>
        {count > 1 && (
          <div className="online-today-dots" role="tablist" aria-label="試合を選ぶ">
            {slides.map((sl, i) => (
              <button
                key={sl.key}
                type="button"
                role="tab"
                aria-selected={i === at}
                aria-label={sl.label}
                className={i === at ? 'is-on' : ''}
                onClick={() => setIndex(i)}
              />
            ))}
          </div>
        )}
      </Page>
      {leaving && (
        <Page key={leaving.flipKey} slide={leaving} onLineup={onLineup} leaving onLeft={() => setLeaving(null)}>
          {count > 1 && <div className="online-today-dots" aria-hidden="true" />}
        </Page>
      )}
    </section>
  );
}
