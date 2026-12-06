// ============================================================
// V8（Chrome・Node）の Array.prototype.sort（TimSort。v8/third_party/v8/builtins/array-sort.tq）を
// そのまま JS に写したもの。比較関数を呼ぶ順番と回数まで同じ。
//
// なぜ要るか（2026-12-05）: `arr.sort(() => Math.random() - 0.5)` で混ぜている所が20か所あり、
// Node では乱数の種を固定すれば毎回同じ並びになるが、**ブラウザでは同じ乱数列でも並びが回すたびに
// 変わることがあった**（一人用の開幕日の早送りが、乱数を固定しても揺れた）。混ぜ方を Fisher–Yates に
// 変えると乱数の引き方が変わり、オンラインの初期メンバーセット（種から作り直す。online-pack-check の
// 指紋）まで変わってしまう。そこで Node の並べ替えと**同じ結果**を、どこで回しても同じに出すため写した。
// 答え合わせ: Node の sort と比べて、長さ2〜5000・乱数の比較関数で並びと呼ぶ回数が一致（20820通り）。
// ⚠ V8 と違い `undefined` の要素・穴を末尾へ寄せない（V8 は比較せずに末尾へ回す）。選手・球団・数の配列だけに使う
//   （`undefined` の混ざる配列では Node と並びがずれる。監査24）。
// ⚠ 中身を「きれいに」書き直さないこと。比較の順番が1つ変わるだけで乱数の引き方が変わる。
// ============================================================
const MIN_GALLOP_WINS = 7;
export function v8Sort(a, cmp) {
  const n = a.length;
  if (n < 2) return a;
  const compare = (x, y) => { const v = Number(cmp(x, y)); return Number.isNaN(v) ? 0 : v; };
  const w = a; // in place
  const runBase = [], runLen = [];
  let minGallop = 7;

  const gallopLeft = (arr, key, base, length, hint) => {
    let lastOfs = 0, offset = 1;
    let order = compare(arr[base + hint], key);
    if (order < 0) {
      const maxOfs = length - hint;
      while (offset < maxOfs) {
        order = compare(arr[base + hint + offset], key);
        if (order >= 0) break;
        lastOfs = offset; offset = (offset << 1) + 1;
        if (offset <= 0) offset = maxOfs;
      }
      if (offset > maxOfs) offset = maxOfs;
      lastOfs += hint; offset += hint;
    } else {
      const maxOfs = hint + 1;
      while (offset < maxOfs) {
        order = compare(arr[base + hint - offset], key);
        if (order < 0) break;
        lastOfs = offset; offset = (offset << 1) + 1;
        if (offset <= 0) offset = maxOfs;
      }
      if (offset > maxOfs) offset = maxOfs;
      const tmp = lastOfs; lastOfs = hint - offset; offset = hint - tmp;
    }
    lastOfs++;
    while (lastOfs < offset) {
      const m = lastOfs + ((offset - lastOfs) >> 1);
      order = compare(arr[base + m], key);
      if (order < 0) lastOfs = m + 1; else offset = m;
    }
    return offset;
  };
  const gallopRight = (arr, key, base, length, hint) => {
    let lastOfs = 0, offset = 1;
    let order = compare(key, arr[base + hint]);
    if (order < 0) {
      const maxOfs = hint + 1;
      while (offset < maxOfs) {
        order = compare(key, arr[base + hint - offset]);
        if (order >= 0) break;
        lastOfs = offset; offset = (offset << 1) + 1;
        if (offset <= 0) offset = maxOfs;
      }
      if (offset > maxOfs) offset = maxOfs;
      const tmp = lastOfs; lastOfs = hint - offset; offset = hint - tmp;
    } else {
      const maxOfs = length - hint;
      while (offset < maxOfs) {
        order = compare(key, arr[base + hint + offset]);
        if (order < 0) break;
        lastOfs = offset; offset = (offset << 1) + 1;
        if (offset <= 0) offset = maxOfs;
      }
      if (offset > maxOfs) offset = maxOfs;
      lastOfs += hint; offset += hint;
    }
    lastOfs++;
    while (lastOfs < offset) {
      const m = lastOfs + ((offset - lastOfs) >> 1);
      order = compare(key, arr[base + m]);
      if (order < 0) offset = m; else lastOfs = m + 1;
    }
    return offset;
  };
  const copy = (src, si, dst, di, len) => {
    if (src === dst && si < di) { for (let i = len - 1; i >= 0; i--) dst[di + i] = src[si + i]; }
    else { for (let i = 0; i < len; i++) dst[di + i] = src[si + i]; }
  };
  const mergeLow = (baseA, lengthA, baseB, lengthB) => {
    const t = w.slice(baseA, baseA + lengthA);
    let dest = baseA, ct = 0, cb = baseB;
    w[dest++] = w[cb++];
    let state = null; // 'succeed' | 'copyB'
    if (--lengthB === 0) state = 'succeed';
    else if (lengthA === 1) state = 'copyB';
    else {
      let mg = minGallop;
      outer: for (;;) {
        let winsA = 0, winsB = 0;
        for (;;) {
          const order = compare(w[cb], t[ct]);
          if (order < 0) {
            w[dest++] = w[cb++]; ++winsB; --lengthB; winsA = 0;
            if (lengthB === 0) { state = 'succeed'; break outer; }
            if (winsB >= mg) break;
          } else {
            w[dest++] = t[ct++]; ++winsA; --lengthA; winsB = 0;
            if (lengthA === 1) { state = 'copyB'; break outer; }
            if (winsA >= mg) break;
          }
        }
        ++mg;
        let first = true;
        while (winsA >= MIN_GALLOP_WINS || winsB >= MIN_GALLOP_WINS || first) {
          first = false;
          mg = Math.max(1, mg - 1);
          minGallop = mg;
          winsA = gallopRight(t, w[cb], ct, lengthA, 0);
          if (winsA > 0) {
            copy(t, ct, w, dest, winsA);
            dest += winsA; ct += winsA; lengthA -= winsA;
            if (lengthA === 1) { state = 'copyB'; break outer; }
            if (lengthA === 0) { state = 'succeed'; break outer; }
          }
          w[dest++] = w[cb++];
          if (--lengthB === 0) { state = 'succeed'; break outer; }
          winsB = gallopLeft(w, t[ct], cb, lengthB, 0);
          if (winsB > 0) {
            copy(w, cb, w, dest, winsB);
            dest += winsB; cb += winsB; lengthB -= winsB;
            if (lengthB === 0) { state = 'succeed'; break outer; }
          }
          w[dest++] = t[ct++];
          if (--lengthA === 1) { state = 'copyB'; break outer; }
        }
        ++mg;
        minGallop = mg;
      }
    }
    if (state === 'succeed') { if (lengthA > 0) copy(t, ct, w, dest, lengthA); }
    else { copy(w, cb, w, dest, lengthB); w[dest + lengthB] = t[ct]; }
  };
  const mergeHigh = (baseA, lengthA, baseB, lengthB) => {
    const t = w.slice(baseB, baseB + lengthB);
    let dest = baseB + lengthB - 1, ct = lengthB - 1, ca = baseA + lengthA - 1;
    w[dest--] = w[ca--];
    let state = null; // 'succeed' | 'copyA'
    if (--lengthA === 0) state = 'succeed';
    else if (lengthB === 1) state = 'copyA';
    else {
      let mg = minGallop;
      outer: for (;;) {
        let winsA = 0, winsB = 0;
        for (;;) {
          const order = compare(t[ct], w[ca]);
          if (order < 0) {
            w[dest--] = w[ca--]; ++winsA; --lengthA; winsB = 0;
            if (lengthA === 0) { state = 'succeed'; break outer; }
            if (winsA >= mg) break;
          } else {
            w[dest--] = t[ct--]; ++winsB; --lengthB; winsA = 0;
            if (lengthB === 1) { state = 'copyA'; break outer; }
            if (winsB >= mg) break;
          }
        }
        ++mg;
        let first = true;
        while (winsA >= MIN_GALLOP_WINS || winsB >= MIN_GALLOP_WINS || first) {
          first = false;
          mg = Math.max(1, mg - 1);
          minGallop = mg;
          let k = gallopRight(w, t[ct], baseA, lengthA, lengthA - 1);
          winsA = lengthA - k;
          if (winsA > 0) {
            dest -= winsA; ca -= winsA;
            copy(w, ca + 1, w, dest + 1, winsA);
            lengthA -= winsA;
            if (lengthA === 0) { state = 'succeed'; break outer; }
          }
          w[dest--] = t[ct--];
          if (--lengthB === 1) { state = 'copyA'; break outer; }
          k = gallopLeft(t, w[ca], 0, lengthB, lengthB - 1);
          winsB = lengthB - k;
          if (winsB > 0) {
            dest -= winsB; ct -= winsB;
            copy(t, ct + 1, w, dest + 1, winsB);
            lengthB -= winsB;
            if (lengthB === 1) { state = 'copyA'; break outer; }
            if (lengthB === 0) { state = 'succeed'; break outer; }
          }
          w[dest--] = w[ca--];
          if (--lengthA === 0) { state = 'succeed'; break outer; }
        }
        ++mg;
        minGallop = mg;
      }
    }
    if (state === 'succeed') { if (lengthB > 0) copy(t, 0, w, dest - (lengthB - 1), lengthB); }
    else {
      dest -= lengthA; ca -= lengthA;
      copy(w, ca + 1, w, dest + 1, lengthA);
      w[dest] = t[ct];
    }
  };
  const mergeAt = (i) => {
    let baseA = runBase[i], lengthA = runLen[i];
    const baseB = runBase[i + 1];
    let lengthB = runLen[i + 1];
    runLen[i] = lengthA + lengthB;
    if (i === runBase.length - 3) { runBase[i + 1] = runBase[i + 2]; runLen[i + 1] = runLen[i + 2]; }
    runBase.pop(); runLen.pop();
    const k = gallopRight(w, w[baseB], baseA, lengthA, 0);
    baseA += k; lengthA -= k;
    if (lengthA === 0) return;
    lengthB = gallopLeft(w, w[baseA + lengthA - 1], baseB, lengthB, lengthB - 1);
    if (lengthB === 0) return;
    if (lengthA <= lengthB) mergeLow(baseA, lengthA, baseB, lengthB);
    else mergeHigh(baseA, lengthA, baseB, lengthB);
  };
  const invariant = (n) => (n < 2 ? true : runLen[n - 2] > runLen[n - 1] + runLen[n]);
  const mergeCollapse = () => {
    while (runBase.length > 1) {
      let n = runBase.length - 2;
      if (!invariant(n + 1) || !invariant(n)) {
        if (runLen[n - 1] < runLen[n + 1]) --n;
        mergeAt(n);
      } else if (runLen[n] <= runLen[n + 1]) {
        mergeAt(n);
      } else break;
    }
  };
  const mergeForceCollapse = () => {
    while (runBase.length > 1) {
      let n = runBase.length - 2;
      if (n > 0 && runLen[n - 1] < runLen[n + 1]) --n;
      mergeAt(n);
    }
  };
  const countAndMakeRun = (lowArg, high) => {
    const low = lowArg + 1;
    if (low === high) return 1;
    let runLength = 2;
    const elementLow = w[low];
    let order = compare(elementLow, w[low - 1]);
    const desc = order < 0;
    let prev = elementLow;
    for (let idx = low + 1; idx < high; ++idx) {
      const cur = w[idx];
      order = compare(cur, prev);
      if (desc) { if (order >= 0) break; } else if (order < 0) break;
      prev = cur; ++runLength;
    }
    if (desc) {
      let lo = lowArg, hi = lowArg + runLength - 1;
      while (lo < hi) { const tmp = w[lo]; w[lo++] = w[hi]; w[hi--] = tmp; }
    }
    return runLength;
  };
  const binaryInsertionSort = (low, startArg, high) => {
    let start = low === startArg ? startArg + 1 : startArg;
    for (; start < high; ++start) {
      let left = low, right = start;
      const pivot = w[start];
      while (left < right) {
        const mid = left + ((right - left) >> 1);
        if (compare(pivot, w[mid]) < 0) right = mid; else left = mid + 1;
      }
      for (let p = start; p > left; --p) w[p] = w[p - 1];
      w[left] = pivot;
    }
  };
  let n2 = n, r = 0;
  while (n2 >= 64) { r |= n2 & 1; n2 >>= 1; }
  const minRun = n2 + r;
  let low = 0, remaining = n;
  while (remaining !== 0) {
    let cur = countAndMakeRun(low, low + remaining);
    if (cur < minRun) {
      const forced = Math.min(minRun, remaining);
      binaryInsertionSort(low, low + cur, low + forced);
      cur = forced;
    }
    runBase.push(low); runLen.push(cur);
    mergeCollapse();
    low += cur; remaining -= cur;
  }
  mergeForceCollapse();
  return a;
}
