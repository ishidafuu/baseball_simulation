// 「次の試合まで」: 1日進行（`handleProgressDate(1)`）を、次の自チームの試合の日まで繰り返す。
// DateProgressScreen.jsx から切り出したフック。
import { useState, useEffect, useMemo, useRef } from 'react';
import { advanceDate, compareDates } from '../../season/seasonManager.js';
import { getNextGame } from '../../season/scheduleGenerator.js';

// `modalOpen`: 注意を要するダイアログ（試合前・大会の試合・フェーズ移行・甲子園の結果・スポーツ新聞）のどれかが開いている
export function useAutoAdvance({ seasonData, userTeamName, isSimulating, modalOpen, handleProgressDate }) {
  // ── 「次の試合まで」: 1日進行を繰り返す ──────────────────────────────
  // ⚠ **`progressToNextGame` で日付を飛ばしてはいけない**。あれは `currentDate` を
  //    次の試合日に差し替えるだけなので、間の日の試合・背景の大会・イベント判定に加えて
  //    `progressDate` の日数ループ（`recoverAllPitcherFatigue` と
  //    `updateAllPlayersCondition`）まで丸ごと抜ける。イベントは日付の完全一致でしか
  //    発火しないから、飛ばした日の分は後から戻ってこない。
  //    （`dateProgression.js` の `progressToNextGame` と、いまは無い `seasonProgress.js` の
  //    `handleProgressToNextGame` は、この理由で死んだまま残っていたので除去した。
  //    復活させず、1日進行をそのまま繰り返すこと。）
  const nextUserGame = useMemo(() => {
    if (!seasonData?.schedule || !seasonData?.currentDate) return null;
    return getNextGame(seasonData.schedule, seasonData.currentDate, userTeamName);
  }, [seasonData?.schedule, seasonData?.currentDate, userTeamName]);

  // 繰り返しの上限。⚠ 日数は**ゲームの暦**（`advanceDate`）で数えること。
  //    `getDaysInMonth` を持っている暦なので、JSの Date で引き算すると合わない年がある。
  //    今日の試合（まだ結果が無いもの）は 0 を返す＝「次の試合まで」は出番なし。
  const daysToNextGame = useMemo(() => {
    if (!nextUserGame) return -1;
    let n = 0;
    let d = seasonData.currentDate;
    while (compareDates(d, nextUserGame.date) < 0 && n < 60) { d = advanceDate(d, 1); n++; }
    return compareDates(d, nextUserGame.date) === 0 ? n : -1;
  }, [nextUserGame, seasonData?.currentDate]);

  const [autoAdvanceLeft, setAutoAdvanceLeft] = useState(0);
  const autoAdvanceDayRef = useRef(null);

  const startAutoAdvance = () => {
    if (isSimulating || daysToNextGame < 1) return;
    // 押し直したときに動き出すよう、始める時に印を落とす（下の latch の説明を参照）
    autoAdvanceDayRef.current = null;
    // ⚠ **+1 すること**。試合日に「着く」だけだと試合前モーダルが出ず、
    //    着いた画面でもう一度ボタンを押させることになる（実測でそうなった）。
    //    試合日にもう一度 `handleProgressDate` を呼べば、その中の試合チェックが
    //    モーダルを出して false を返す＝そこが終点になる。
    //    采配できないモード・フェーズなら試合は自動消化されて1日だけ余分に進むが、
    //    それは「1日進める」を押したのと同じ結果で、残り日数が0なのでそこで止まる。
    setAutoAdvanceLeft(daysToNextGame + 1);
  };

  useEffect(() => {
    if (autoAdvanceLeft <= 0) return;
    // 注意を要するダイアログが開いたら、そこが終点
    if (modalOpen) {
      setAutoAdvanceLeft(0);
      return;
    }
    const d = seasonData?.currentDate;
    const key = `${d?.year}-${d?.month}-${d?.day}`;
    // 同じ日で2回進めない。`StrictMode` のマウント時2回実行と、
    // 「進まなかった日での再入」を同時に塞ぐ（`resumedDayRef` と同じ書き方）
    if (autoAdvanceDayRef.current === key) { setAutoAdvanceLeft(0); return; }
    autoAdvanceDayRef.current = key;
    // 進めたら残りを減らす。引き止められたら（モーダルが出た等）そこで終わり
    if (handleProgressDate(1)) setAutoAdvanceLeft(n => n - 1);
    else setAutoAdvanceLeft(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoAdvanceLeft, seasonData?.currentDate]);

  return { nextUserGame, daysToNextGame, autoAdvanceLeft, startAutoAdvance };
}
