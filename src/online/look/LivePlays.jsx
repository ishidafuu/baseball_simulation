// ============================================================
// 新しい見た目段3: 打席速報。試合の小窓（`GameHistory.jsx` の `GameRecord`）で、
// 試合を1打席ずつ追う（球場の図に走者と打球の線、実況の1行、その回の流れ）。
//
// ⚠ 中身は `playByPlay.js`（試合の `plays` から作る）。1球ごとの観戦記録（1試合約180KB）は使わない。
// ⚠ 入のときだけ出す（呼ぶ側の `GameRecord` が見る）。版20より前の試合には塁と打球の記録が無いので出さない。
// ⚠ `motion` のときは球場の図の代わりに「動きで見る」（`PlayMotion.jsx`）。自動は動きが終わってから次へ。
// ⚠ 点の帯の下に、いつも出ている情報欄（カウント・投手・打者・走者。中身は `liveBoard.js`。先方 Issue #15）。
// ⚠ 中継風（先方 Issue #17 の1段目）: 見出しはスコアボード（点・回・走者の菱形・BSO・投手の球数）、
//    投手交代・代打のテロップ、打席に入るときの打者の紹介、長打の打球のデータ、上のスコアボード（回を押すとその回だけ）。
//    結果の文と点は、動きが終わってから出す（先に出すと、見る前に結果が分かってしまう）。
// ⚠ 2段目（#17）: 実況の一言・勝負所の帯。中身は `playCall.js`。
//    どちらも「動きで見る」のときだけ（打席速報の文はアプリの写し元なので変えない）。
//    ⚠ スローのリプレイ（本塁打・勝ち越し・好守のあと）は先方 Issue #24 で外した（`replayReasonOf` は残してあるが呼ばない）。
// ⚠ 先方 Issue #24: 見出しの上にその日のスコアボード（いまの打席までの点）。回の数字を押すと、その回の打席だけを送る。
// ⚠ 3段目（#17）: 状況の数字（得点圏打率・この投手との対戦。中身は `situational.js`、試合の前の分はサーバーが
//    `situational` として添える）、本塁打の「今季N号」、試合終了のまとめ（勝敗投手・セーブ・決勝打・本塁打）。
//    客席の応援と花火は絵の側（`motionPaint.js`）。
// ============================================================
import React, { useEffect, useMemo, useState } from 'react';
import { PlayField, TeamMark, PlayerFace } from './Art.jsx';
import { liveScenes, highlightIndexes, orderPosition, basesText } from './playByPlay.js';
import PlayMotion from './PlayMotion.jsx';
import { basesBeforeOf } from './playMotion.js';
import { callOf, clutchOf, homerNumberOf, milestoneHomer, finalSummaryOf } from './playCall.js';
import { situationalAt, rispText, vsText } from './situational.js';
import { liveBoard, inningsText, batterLine, seasonEraText, seasonBatText, orderText, lineScoreUpTo, battedText } from './liveBoard.js';
import { playTone } from '../gamePlays.js';
import { teamShort } from '../gameText.js';
import { GameSpray } from '../GameCharts.jsx';
import { FORM_SHORT } from '../../utils/constants.js';

const AUTO_MS = 1800;
/** 動きで見るとき、動きが終わってから次の打席までの間 */
const MOTION_GAP_MS = 700;

const BASE_SHORT = ['', '一', '二', '三'];

/** 丸の並び（`on` 個を灯す） */
const Lamps = ({ n, on, kind }) =>
  Array.from({ length: n }, (_, i) => <i key={i} data-on={on > i || undefined} data-kind={kind} />);

/**
 * BSO（中継の並び。B 3つ・S 2つ・O 2つ）。`count` が無い（カウントの記録の無い古い試合・走塁だけの行）ときは O だけ。
 * 三振で S を3つ目まで灯すときは `strikes` が 3（そのときだけ S の丸を3つにする）。
 * 3つ目のアウトの結果も同じで、O の丸を3つにして全部灯す（毎晩の見回り 2026-12-04。
 * 試合終了・チェンジの打席で灯が2つのままだった）
 */
function Bso({ count, outs }) {
  const label = `${count ? `${count.balls}ボール${count.strikes}ストライク` : ''}${outs}アウト`;
  return (
    <div className="online-live-bso" role="img" aria-label={label} data-testid="live-bso">
      {count && (
        <span>
          <b>B</b>
          <Lamps n={3} on={count.balls} kind="ball" />
        </span>
      )}
      {count && (
        <span>
          <b>S</b>
          <Lamps n={count.strikes >= 3 ? 3 : 2} on={count.strikes} kind="strike" />
        </span>
      )}
      <span>
        <b>O</b>
        <Lamps n={outs >= 3 ? 3 : 2} on={outs} kind="out" />
      </span>
    </div>
  );
}

/** K ボード（この試合の奪三振。空振りは K、見逃しは左右を返した K） */
function KBoard({ ks }) {
  if (!ks?.length) return null;
  return (
    <span className="online-live-kboard" aria-label={`奪三振${ks.length}`}>
      {ks.map((k, i) => (
        <i key={i} data-looking={k === 'looking' || undefined}>
          K
        </i>
      ))}
    </span>
  );
}

/** 投手のこの試合の主な数字（情報欄の2段目。「3⅓回 1失点」。打者から登板したばかりなら「この打者から」） */
function pitcherShortLine(p) {
  if (!p) return '';
  if (!p.faced && !p.outs) return 'この打者から登板';
  return `${inningsText(p.outs)} ${p.runs}失点`;
}

/**
 * 走者（スコアボードの菱形に添える。「一 伊藤」。先方 Issue #21 で、走者の表示を菱形1つにまとめた）。
 * 名前が分からない走者は塁だけ
 */
function RunnerNames({ runners, bases }) {
  const on = [1, 2, 3].filter((b) => runners[b] || bases & (1 << (b - 1)));
  if (!on.length) return null;
  return (
    <span className="online-live-runner-names" data-testid="live-runners">
      {on.map((b) => (
        <span key={b}>
          <b>{BASE_SHORT[b]}</b>
          {(runners[b]?.name || '').split(/[\s　]/)[0] || '走者'}
        </span>
      ))}
    </span>
  );
}

/**
 * いつも出している情報欄。`state` は `liveBoard` の1つの `before` か `after`。
 * `bso` は `{ count, outs }`（呼ぶ側が投球の前・結果の後を決める）
 */
function Board({ scene, state, upcoming }) {
  const era = seasonEraText(scene.pitcher?.season);
  // 投げ方（「右サイド」「左アンダー」。先方 Issue #20）。いちばん多いスリークォーターは記録に書かない（古い試合と
  // 見分けられない）ので出さない
  const form = scene.pitcherForm && scene.pitcherForm !== 'threeQuarter' ? `${scene.pitcherThrows === 'L' ? '左' : '右'}${FORM_SHORT[scene.pitcherForm]}` : '';
  const season = seasonBatText(scene.batter?.season);
  const order = orderText(scene.batter);
  return (
    <div className="online-live-board" data-testid="live-board">
      {scene.pitcher && (
        <p>
          <span>投手</span>
          <strong>{scene.pitcher.name}</strong>
          {form && (
            <em className="online-live-order" data-testid="live-pitch-form">
              {form}
            </em>
          )}
          {era && <em className="online-live-season">{era}</em>}
          <small>{pitcherShortLine(state.pitcher)}</small>
          <KBoard ks={state.pitcher?.ks} />
        </p>
      )}
      {scene.batter && (
        <p>
          <span>打者</span>
          {order && <em className="online-live-order">{order}</em>}
          <strong>{scene.batter.name}</strong>
          {season && <em className="online-live-season">{season}</em>}
          <small>{batterLine(state.batter, upcoming)}</small>
        </p>
      )}
    </div>
  );
}

/** 走者の菱形（スコアボード。一塁＝右・二塁＝上・三塁＝左） */
function Diamond({ bases, names = [] }) {
  const label = [basesText(bases), ...names.map((n, b) => (n && bases & (1 << b) ? `${BASE_SHORT[b + 1]}塁 ${n}` : '')).filter(Boolean)].join(' ');
  const spots = [
    [21, 14],
    [14, 7],
    [7, 14],
  ];
  return (
    <svg className="online-live-diamond" viewBox="0 0 28 22" width="34" height="27" role="img" aria-label={label}>
      {spots.map(([x, y], b) => (
        <rect key={b} x={x - 4} y={y - 4} width="8" height="8" transform={`rotate(45 ${x} ${y})`} data-on={bases & (1 << b) ? true : undefined} />
      ))}
    </svg>
  );
}

/**
 * スコアボード（いまの打席までの点）。列は9回か、いまの回までの多いほう。
 * ⚠ 列の数を試合の最後の回にしない: 1回から12列・7列と出ると、延長・コールドが見る前に分かる（監査23）。
 *    押して効くのは試合にある回（`pickMax`）まで。9回より前に終わった試合の残りの列も同じ見た目のボタンにして、
 *    押しても何もしない（disabled にするとスマホ幅で薄く出て、見る前にコールドと分かる）。
 */
function LineScore({ game, line, pickMax = 0, picked = 0, onPick, testid = 'live-linescore' }) {
  const cols = Math.max(9, line.innings);
  // ⚠ 裏がまだの回（null）は空欄。以前は `?? 0` で、まだ攻撃していない裏が「0」と出ていた（監査 2026-12-02）
  const cell = (row, k) => (k < line.innings ? (row[k] ?? '') : '');
  return (
    <table className="online-live-linescore" data-testid={testid} data-pickable={onPick ? 'on' : undefined}>
      <thead>
        <tr>
          <th />
          {Array.from({ length: cols }, (_, k) =>
            onPick ? (
              <th key={k} data-picked={picked === k + 1 || undefined}>
                <button
                  type="button"
                  aria-pressed={picked === k + 1}
                  aria-label={`${k + 1}回だけ見る`}
                  onClick={() => k + 1 <= pickMax && onPick(k + 1)}
                >
                  {k + 1}
                </button>
              </th>
            ) : (
              <th key={k}>{k + 1}</th>
            ),
          )}
          <th>計</th>
          <th>安</th>
          <th>失</th>
        </tr>
      </thead>
      <tbody>
        {['away', 'home'].map((side) => (
          <tr key={side}>
            <th>{teamShort(game[side])}</th>
            {Array.from({ length: cols }, (_, k) => (
              <td key={k}>{cell(line[side], k)}</td>
            ))}
            <td className="is-total">{line.runs[side]}</td>
            <td>{line.hits[side]}</td>
            <td>{line.errors[side]}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** 投手交代・代打のテロップ */
function ChangeAlert({ change }) {
  if (!change) return null;
  if (change.kind === 'pitcher')
    return (
      <div className="online-live-alert" data-testid="live-change">
        <b>ピッチャー交代</b>
        {change.from?.name} → <strong>{change.to?.name}</strong>
        {seasonEraText(change.to?.season) && <small>{seasonEraText(change.to.season)}</small>}
      </div>
    );
  return (
    <div className="online-live-alert" data-testid="live-change">
      <b>代打</b>
      <strong>{change.to?.name}</strong>
      {seasonBatText(change.to?.season) && <small>{seasonBatText(change.to.season)}</small>}
    </div>
  );
}

/** 試合終了のまとめ（最後の打席の結果が出たら） */
function FinalSummary({ game, summary }) {
  if (!summary) return null;
  return (
    <div className="online-live-final" data-testid="live-final">
      <p>
        <b>試合終了</b>
        <span>
          {teamShort(game.away)} {summary.score.away} - {summary.score.home} {teamShort(game.home)}
        </span>
        <em>{summary.winner ? `${summary.winner}の勝ち` : '引き分け'}</em>
      </p>
      {summary.rows.length > 0 && (
        <dl>
          {summary.rows.map((r) => (
            <div key={r.label} data-mark={r.label}>
              <dt>{r.label}</dt>
              <dd>{r.text}</dd>
            </div>
          ))}
        </dl>
      )}
      {/* この試合の打球図（先方 Issue #23。打球の記録が無い試合は「記録がありません」） */}
      <GameSpray game={game} />
    </div>
  );
}

/** 三振の後、S を3つ灯したままにする間 */
const STRIKE_FLASH_MS = 900;

export default function LivePlays({ game, motion = false }) {
  const scenes = useMemo(() => liveScenes(game, teamShort), [game]);
  const board = useMemo(() => liveBoard(scenes), [scenes]);
  const highlights = useMemo(() => highlightIndexes(scenes), [scenes]);
  const [index, setIndex] = useState(0);
  const [auto, setAuto] = useState(false);
  const [only, setOnly] = useState(false);
  // 先方 Issue #24: スコアボードで選んだ回（0 = 全部）
  const [pickedInning, setPickedInning] = useState(0);
  // 動きで見る: 速さ（1・2）、もう一度の鍵、動きが終わった場面
  const [speed, setSpeed] = useState(1);
  const [replay, setReplay] = useState(0);
  const [finished, setFinished] = useState(-1);
  // 動きが終わった場面（自動で次へ進む合図）
  const [rested, setRested] = useState(-1);
  const lastInning = useMemo(() => scenes.reduce((m, s) => Math.max(m, s.inning), 0), [scenes]);
  const order = useMemo(() => {
    const all = scenes.map((_, i) => i);
    const base = only && highlights.length ? highlights : all;
    if (!pickedInning) return base;
    const inInning = base.filter((i) => scenes[i].inning === pickedInning);
    // その回に見どころが無いときは、その回の打席を全部出す
    return inInning.length ? inInning : all.filter((i) => scenes[i].inning === pickedInning);
  }, [only, highlights, scenes, pickedInning]);
  const at = orderPosition(order, index);
  const go = (step) => setIndex(order[Math.max(0, Math.min(order.length - 1, at + step))] ?? 0);
  // 最後の打席で「自動」を押したら頭から
  const toggleAuto = () => {
    if (!auto && at >= order.length - 1) setIndex(order[0] ?? 0);
    setAuto(!auto);
  };
  // 切りかえても、いま出ている場面から続ける
  const toggleOnly = () => {
    setIndex(order[at] ?? 0);
    setOnly(!only);
  };
  // スコアボードの回を押す: その回の最初の打席へ。同じ回をもう一度押すと全部に戻す
  const pickInning = (n) => {
    setAuto(false);
    if (pickedInning === n) {
      setPickedInning(0);
      return;
    }
    setPickedInning(n);
    const first = scenes.findIndex((s) => s.inning === n);
    if (first >= 0) setIndex(first);
  };
  // 自動で次の打席へ（最後まで来たら止まる）
  useEffect(() => {
    if (!auto) return undefined;
    if (at >= order.length - 1) {
      setAuto(false);
      return undefined;
    }
    // 動きで見るときは、いまの場面の動きが終わるまで待つ
    if (motion && rested !== order[at]) return undefined;
    const timer = setTimeout(() => setIndex(order[at + 1]), motion ? MOTION_GAP_MS : AUTO_MS);
    return () => clearTimeout(timer);
  }, [auto, at, order, motion, rested]);
  const now = order[at];
  // 場面を移ったら、動きの済みの印を消す（描く前に。React の「前の値を覚えて描く間に直す」形）。
  // ⚠ 2026-12-02 監査。結果まで見た場面へ戻ったときも、動きより先に結果と点が出ていた
  const [shownScene, setShownScene] = useState(now);
  if (shownScene !== now) {
    setShownScene(now);
    setFinished(-1);
    setRested(-1);
  }
  const scene = scenes[now];
  const beforeNow = scene ? basesBeforeOf(scenes, now) : 0;
  // 三振の結果が出たら、S を3つ目まで灯してから消す（動きで見るのときだけ）
  const [strikeFlash, setStrikeFlash] = useState(-1);
  useEffect(() => {
    if (!motion || finished !== now || scenes[now]?.code !== '振') return undefined;
    setStrikeFlash(now);
    const timer = setTimeout(() => setStrikeFlash(-1), STRIKE_FLASH_MS);
    return () => clearTimeout(timer);
  }, [motion, finished, now, scenes]);
  if (!scene) return <p className="online-muted">この試合の打席の記録はありません。</p>;
  // 動きで見る: 動きが終わるまでは、打席の前の点・アウト・塁を出す
  const revealed = !motion || finished === now;
  const before = beforeNow;
  // 勝負所の帯（打席の前だけ。動きで見るときだけ）
  const clutch = motion && !revealed ? clutchOf(scene, before) : null;
  // 実況の一言（結果が出たら。動きで見るときだけ）
  const call = motion && revealed ? callOf(scene) : null;
  // BSO: 投球の前は最後の1球の前のカウントと前のアウト。結果が出たら O を進め、B・S を消す
  //（打席速報＝動かない図のときは、カウントを残したまま O だけ進める）
  const bso = !revealed
    ? { count: scene.count, outs: scene.outsBefore }
    : strikeFlash === now
      ? { count: { balls: scene.count?.balls ?? 0, strikes: 3 }, outs: scene.outsBefore }
      : { count: scene.count && (motion ? { balls: 0, strikes: 0 } : scene.count), outs: scene.outs };
  const score = revealed ? scene.score : scene.scoreBefore;
  const state = revealed ? board[now].after : board[now].before;
  const shownBases = revealed ? scene.basesAfter || 0 : before;
  // 投手の球数（その打席の前・後。記録の無い古い試合は null）
  const pitches = state.pitcher?.pitches || null;
  // 見出しの上のスコアボード: いまの打席までの点（動きが終わる前は、この打席の前まで）
  const topLine = lineScoreUpTo(scenes, revealed ? now : now - 1);
  const batted = revealed ? battedText(scene) : '';
  // 状況の数字（打席の前）: 得点圏打率（得点圏のときだけ）・この投手との対戦
  const facts = !revealed ? situationalAt(game.situational, scenes, now) : null;
  const factsText = facts ? [rispText(facts.risp), vsText(scene.pitcher?.name, facts.vs)].filter(Boolean) : [];
  // 記録達成（本塁打の今季の号数）
  const homerNo = revealed ? homerNumberOf(scenes, now) : null;
  // 試合終了のまとめ（最後の打席の結果が出て、動きで見るならリプレイまで終わってから）
  const final = revealed && now === scenes.length - 1 && (!motion || rested === now) ? finalSummaryOf(game, scenes, teamShort) : null;
  // その半回の、いまの打席までの流れ（新しい順に4つ）
  const flow = scenes
    .map((s, i) => ({ s, i }))
    .filter(({ s, i }) => s.inning === scene.inning && s.half === scene.half && (revealed ? i <= now : i < now))
    .slice(-4)
    .reverse();
  return (
    <section
      className="online-live"
      data-motion={motion || undefined}
      data-clutch={clutch ? 'on' : undefined}
      aria-label={motion ? '動きで見る' : '打席速報'}
    >
      <LineScore game={game} line={topLine} pickMax={lastInning} picked={pickedInning} onPick={pickInning} testid="live-topboard" />
      <header className="online-live-bug">
        <span className="online-live-score">
          <TeamMark team={game.away} size={24} />
          {teamShort(game.away)}
          <b>{score.away}</b>-<b>{score.home}</b>
          {teamShort(game.home)}
          <TeamMark team={game.home} size={24} />
        </span>
        <span className="online-live-inning">
          {scene.inning}回{scene.half === 't' ? '表' : '裏'}
          <Diamond bases={shownBases} names={[1, 2, 3].map((b) => state.runners[b]?.name || null)} />
          <RunnerNames runners={state.runners} bases={shownBases} />
          <Bso count={bso.count} outs={bso.outs} />
          {pitches != null && (
            <small className="online-live-pitches" title="投手の球数">
              {pitches}球
            </small>
          )}
        </span>
      </header>
      {!revealed && <ChangeAlert change={board[now].change} />}
      {clutch && (
        <div className="online-live-clutch" role="status" data-testid="live-clutch">
          <b>{clutch.head}</b>
          {clutch.text}
        </div>
      )}
      <Board scene={scene} state={state} upcoming={!revealed} />
      {motion ? (
        <div className="online-motion">
          <PlayMotion
            game={game}
            scene={scene}
            before={before}
            runners={board[now].before.runners}
            speed={speed}
            replayKey={replay}
            onDone={() => {
              setFinished(now);
              setRested(now);
            }}
          />
          <div className="online-motion-tools">
            <button
              type="button"
              onClick={() => {
                // もう一度: 結果を隠し直し、動きが終わるまで自動で次へ行かない
                setFinished(-1);
                setRested(-1);
                setReplay((n) => n + 1);
              }}
            >
              ↻ もう一度
            </button>
            <button type="button" aria-pressed={speed === 2} onClick={() => setSpeed(speed === 2 ? 1 : 2)}>
              ×2
            </button>
          </div>
        </div>
      ) : (
        <PlayField scene={scene} home={game.home} />
      )}
      {/* 結果の帯・ラインスコア・まとめ・流れ（PC の動きで見るは2列に並べて、下の空きをなくす。先方 Issue #21） */}
      <div className="online-live-below">
      {revealed ? (
        <div className="online-live-telop" data-tone={playTone(scene.code, scene.runs)}>
          {/* 実況の一言（動きで見るときだけ） */}
          {call && (
            <em className="online-live-call" data-testid="live-call">
              {call}
            </em>
          )}
          <strong>
            {scene.batter?.name ? `${scene.batter.name}　` : ''}
            {scene.phrase}
          </strong>
          <small>{scene.situation}</small>
          {batted && <small className="online-live-batted">{batted}</small>}
          {homerNo && (
            <b className="online-live-milestone" data-big={milestoneHomer(homerNo) || undefined} data-testid="live-milestone">
              今季{homerNo}号
            </b>
          )}
        </div>
      ) : scene.batter ? (
        // 打者の紹介（打席に入るとき）: 顔・打順と守備位置・名前・今季成績
        <div className="online-live-telop online-live-intro" data-wait data-testid="live-intro">
          <PlayerFace player={scene.batter} team={scene.team} size={40} />
          <div>
            <strong>
              {orderText(scene.batter) && <span>{orderText(scene.batter)}</span>}
              {scene.batter.name}
            </strong>
            <small>
              {seasonBatText(scene.batter.season) ? `${seasonBatText(scene.batter.season)}　` : ''}
              {scene.outsBefore}死{basesText(before)}
            </small>
            {factsText.length > 0 && (
              <small className="online-live-facts" data-testid="live-facts">
                {factsText.map((f) => (
                  <span key={f}>{f}</span>
                ))}
              </small>
            )}
          </div>
        </div>
      ) : (
        <div className="online-live-telop" data-wait>
          <strong>走者が動く</strong>
          <small>
            {scene.outsBefore}死{basesText(before)}
          </small>
        </div>
      )}
      <FinalSummary game={game} summary={final} />
      <ol className="online-live-flow" hidden={!!final}>
        {flow.map(({ s, i }) => (
          <li key={i} data-tone={playTone(s.code, s.runs)} data-now={i === now || undefined}>
            <b>{s.code}</b>
            {s.batter?.name ? `${s.batter.name}　` : ''}
            {s.phrase}
          </li>
        ))}
      </ol>
      </div>
      <nav className="online-live-controls" aria-label="打席を送る">
        <button type="button" onClick={() => go(-1)} disabled={at <= 0}>
          ◀ 前の打席
        </button>
        <button type="button" aria-pressed={auto} onClick={toggleAuto}>
          {auto ? '■ 止める' : '▶ 自動'}
        </button>
        <button type="button" onClick={() => go(1)} disabled={at >= order.length - 1}>
          次の打席 ▶
        </button>
        <button type="button" aria-pressed={only} onClick={toggleOnly} disabled={!highlights.length}>
          見どころだけ
        </button>
        <small>
          {at + 1} / {order.length}
        </small>
      </nav>
    </section>
  );
}
