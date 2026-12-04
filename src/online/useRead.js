import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { STABLE_VIEW_PARTS, viewPartOf } from './viewParts.js';
export const ReadContext = createContext(null);
/**
 * 読むだけの窓口を読む。⚠ 覚えている答え（`readCache.js`。版が同じ間）があれば、
 * 「読み込み中」を挟まずにすぐ出す（開き直すたびに待たされていた）。
 *
 * `keep`: 読み直している間も前の答えを残す（`loading` は true）。版（revision）が上がるたびに
 * 開いている小窓が一度閉じて開き直り、選んだ期間や場面が戻っていた（監査 2026-11-14）。
 * ⚠ 別のものを読み直すとき（球団を切り替えたなど）にも前の答えが残るので、使う側は答えの中身
 *    （`data.teamName` など）で今のものか確かめること
 */
export function useRead(action, query, { keep = false } = {}) {
  const read = useContext(ReadContext);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(() => {
    const hit = action ? read?.peek?.(action, query) : undefined;
    return hit !== undefined
      ? { data: hit, error: '', loading: false }
      : { data: null, error: '', loading: !!action };
  });
  const key = JSON.stringify(query);
  useEffect(() => {
    if (!action) return;
    let cancelled = false;
    const hit = read?.peek?.(action, JSON.parse(key));
    if (hit !== undefined) {
      setResult((old) =>
        old.data === hit && !old.loading && !old.error
          ? old
          : { data: hit, error: '', loading: false },
      );
      return;
    }
    setResult((old) =>
      keep && old.data != null
        ? { ...old, error: '', loading: true }
        : { data: null, error: '', loading: true },
    );
    Promise.resolve()
      .then(() => {
        if (!read) throw new Error('ログイン状態を確認できません');
        return read(action, JSON.parse(key));
      })
      .then((data) => {
        if (!cancelled) setResult({ data, error: '', loading: false });
      })
      .catch((error) => {
        if (!cancelled)
          setResult({ data: null, error: error.message, loading: false });
      });
    return () => {
      cancelled = true;
    };
  }, [action, key, attempt, read, keep]);
  return { ...result, retry: () => setAttempt((n) => n + 1) };
}

/**
 * ビューの「開いたときに取りに行く」部分（`viewParts.js`。通算・能力ランキング・初期メンバー選択のセットの選手）。
 * 軽いビュー（`lite=1`）は外した部分の名前を `lazyParts` に載せてくるので、そのときだけ
 * `viewPart` で取りに行く。載っていなければ（古いサーバー・一人用の写し）ビューの中をそのまま使う。
 * 返事は `useRead` と同じ形（`data` がその部分の中身）。
 * ⚠ ランキングは版（revision）が上がるたびに読み直す（試合が進むと変わる）。セットの選手は手続きの間は
 *    変わらない（`STABLE_VIEW_PARTS`）ので、並んでいるセットが同じ間は読み直さない（版が上がるたびに約350KB を取り直していた）
 * ⚠ 読み直しが失敗しても、前に読めた答えは残す（`error` も返す。画面は前の答えの上に失敗とやり直しを出す）
 */
export function useViewPart(view, name) {
  const lazy = Array.isArray(view?.lazyParts) && view.lazyParts.includes(name);
  const stable = STABLE_VIEW_PARTS.includes(name);
  const query = { part: name, ...(stable ? { sig: partSignature(viewPartOf(view, name)) } : { revision: view?.revision ?? null }) };
  const result = useRead(lazy ? 'viewPart' : null, query, { keep: true });
  const last = useRef(null);
  if (!lazy) return { data: viewPartOf(view, name) ?? null, error: '', loading: false, retry: () => {} };
  // `keep` なので読み直している間（`loading`）の `data` は前の問い合わせの答え。
  // ⚠ セットは答えの中身から見分けを作り直して、いま並んでいるセットの答えかを確かめる（見分けが替わった直後の
  //    1回の描画は、まだ前の答えが `loading: false` で残っている。id は `pack-1`… とどのセットでも同じ）
  const answer = result.data?.part === name ? result.data.value : null;
  const fresh = answer != null && (!stable || partSignature(answer) === query.sig) ? answer : null;
  if (fresh != null && !result.loading) last.current = { value: fresh, sig: query.sig };
  // ⚠ 並んでいるセットが替わったら（別のリーグ・手続き）前のセットの選手は使わない
  const kept = last.current && (!stable || last.current.sig === query.sig) ? last.current.value : null;
  return { ...result, data: stable ? kept : (fresh ?? kept) };
}

/** 並んでいるセットの見分け（id・名前・平均年齢・点）。同じなら選手も同じ */
const partSignature = (packs) => {
  const text = (Array.isArray(packs) ? packs : []).map((p) => `${p?.id}:${p?.name}:${p?.averageAge}:${p?.score}`).join('|');
  let hash = 0;
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) | 0;
  return (hash >>> 0).toString(36);
};
