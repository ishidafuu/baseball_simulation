// ============================================================
// 説明書（docs/baseball/）の絵を、決まった操作から撮り直す。
//
//   npm run docs:shots                    # screens.tsv の全部を撮る（先に npm run build）
//   npm run docs:shots -- home-pc trade-pc  # 名前で選ぶ
//   npm run docs:shots -- --list          # 名前の一覧
//   npm run docs:survey -- online-pc --steps "nav:チーム分析" --every 400 --count 12
//                                         # 撮る場面を探す: 一定間隔で撮って一覧の絵にする
//                                         # （tools/doc-survey/ に書く。git には入れない）
//
// 表は2つ（どちらもタブ区切り・# で始まる行は注記）:
//   docs/baseball/screens.tsv  名前・起動・入力の並び・切り抜き・ファイル名
//   docs/baseball/marks.tsv    ファイル名・番号・場所（`css:<セレクタ>` か `x,y,w,h`（画面の CSS px））
//
// 起動（`start` 列。`:` の後ろは `days=30,w=1280,h=800,zoom=2` のような指定）:
//   online-pc      オンラインの PC。シーズン中のリーグ（参加者1人・`days` 日進めた）を開く
//   online-sp      オンラインのスマホ幅（390x844）。同じリーグ
//   online-tryout  オンラインの PC。年末のトライアウトが開いているリーグ
//   solo           一人用（dist/index.html を vite preview で配る）のタイトル画面
//   リーグはサーバーを立てずに検査の道具（tools/sim-harness/lib/serviceRoute.mjs）で作る。
//   乱数は種で固定する（Node 側も画面側も）ので、同じコードなら同じ絵になる。
//
// 入力の並び（`steps` 列。` ; ` で区切る）:
//   nav:<名前>       PC の左メニュー（`nav.online-page-nav`）のボタン
//   click:<名前>     ボタン・リンク（名前は部分一致、先頭の1つ）。`click:<名前>@<セレクタ>` で範囲を絞る。
//                    `click:<名前>|<見せる言葉>` で GIF の隅に描く言葉を変える
//   tap:<セレクタ>   CSS セレクタで押す
//   hover:<名前>     ボタンに乗せる
//   key:<キー>       キーを押す（Enter・Escape など）
//   scroll:<セレクタ> その要素が見える所まで動かす
//   wait:<ミリ秒>    待つ
//   see:<文字>       その文字が出るまで待つ
//   GIF（ファイル名が .gif）は、入力の前後でコマを撮り、隅に「いま押している物」を描く
//   （押す所に赤い丸、右下に「クリック『保存』」）。`hold:<コマ数>` で今の絵を長めに見せる。
//   `frames:<コマ数>:<ミリ秒>` は入力なしで一定間隔のコマを撮る（動きで見る など、動く物）。
//   `rec` より前の入力は支度として撮らない（切り抜きの場所も `rec` の時点で決める）。
//
// 場所の書き方（枠・切り抜きで共通）: `css:<セレクタ>`（先頭の1つ）・`cssall:<セレクタ>`（当たる物ぜんぶを囲む）・`x,y,w,h`。
// 切り抜き（`crop` 列）: 空なら画面全体。`+16` を足すとまわりに余白。
//   拡大は起動の `zoom=2`（画面の倍率で撮るので、字がつぶれない）。
// ============================================================
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSeededRandom } from '../../src/game/rng.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DOC = join(ROOT, 'docs', 'baseball');
const IMAGES = join(DOC, 'images');
const SURVEY = join(ROOT, 'tools', 'doc-survey');
const SEED = 20261204;

// ⚠ リーグを作る前に Node 側の乱数を固定する（セットの中身・試合の結果が毎回同じになる）
Math.random = createSeededRandom(SEED);
const { launchBrowser, distHtml } = await import('../sim-harness/lib/browser.mjs');
const { seasonService, tryoutService, routeToService } = await import('../sim-harness/lib/serviceRoute.mjs');

// ---------- 表を読む ----------
async function readTsv(file) {
  const text = await readFile(file, 'utf8');
  const lines = text.split('\n').filter((l) => l.trim() && !l.startsWith('#'));
  const [head, ...rows] = lines.map((l) => l.split('\t').map((c) => c.trim()));
  return rows.map((cells) => Object.fromEntries(head.map((h, i) => [h, cells[i] ?? ''])));
}

function parseStart(spec) {
  const [kind, opts = ''] = spec.split(':');
  const o = Object.fromEntries(opts.split(',').filter(Boolean).map((kv) => kv.split('=')));
  const mobile = kind === 'online-sp';
  return {
    kind,
    days: Number(o.days ?? 30),
    width: Number(o.w ?? (mobile ? 390 : 1280)),
    height: Number(o.h ?? (mobile ? 844 : 800)),
    zoom: Number(o.zoom ?? 1),
    mobile,
  };
}

const parseSteps = (s) => (s ? s.split(/\s;\s/).map((x) => x.trim()).filter(Boolean) : []);

// ---------- 開く ----------
const BASE = 'http://localhost:3000';

// リーグは作るのに約30秒かかるので、同じ起動の行どうしで使い回す。
// ⚠ 撮っている間に保存（命令）が走ったら、そのリーグは捨てて次の行で作り直す
//    （前の行の操作が次の絵に写らないように）。
const fixtures = new Map();
async function fixtureFor(st) {
  const key = st.kind === 'online-tryout' ? 'tryout' : `season:${st.days}`; // PC とスマホ幅は同じリーグ
  const hit = fixtures.get(key);
  // どの行から撮っても同じになるように、使い回すときも種を入れ直す（ビューを作るときの抽選も同じにする）
  Math.random = createSeededRandom(SEED);
  if (hit) {
    const revision = (await hit.fixture.store.read()).league?.revision;
    if (revision === hit.revision) return hit.fixture;
  }
  const fixture = st.kind === 'online-tryout' ? await tryoutService() : await seasonService({ days: st.days });
  fixtures.set(key, { fixture, revision: (await fixture.store.read()).league?.revision });
  return fixture;
}

async function open(browser, startSpec) {
  const st = parseStart(startSpec);
  const context = await browser.newContext({
    viewport: { width: st.width, height: st.height },
    deviceScaleFactor: st.zoom,
    isMobile: st.mobile,
    hasTouch: st.mobile,
    locale: 'ja-JP',
    timezoneId: 'Asia/Tokyo',
  });
  // 画面側の乱数も種で固定する（顔・紙面の言い回しの抽選など）
  await context.addInitScript((seed) => {
    let state = seed >>> 0;
    Math.random = () => {
      state += 0x6d2b79f5;
      let v = state;
      v = Math.imul(v ^ (v >>> 15), v | 1);
      v ^= v + Math.imul(v ^ (v >>> 7), v | 61);
      return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
    };
  }, SEED);
  const page = await context.newPage();
  try {
    await goToStart(page, context, st, startSpec);
  } catch (e) {
    await context.close(); // 開けなかったら片付けてから知らせる
    throw e;
  }
  return { context, page, st, close: () => context.close() };
}

async function goToStart(page, context, st, startSpec) {
  if (st.kind.startsWith('online')) {
    // ⚠ 字（public/fonts/）とロゴの絵（public/look/）は、`…/**` で受けた道だけ launchBrowser が public/ から返す。
    //    受けないと localhost:3000 へ取りに行き、代わりの字で描かれる（手元で開発サーバーが動いていれば
    //    そちらの字になり、人によって絵が変わる）。ほかは知らない道として 404。先に置く（後の道が先に当たる）
    await context.route(`${BASE}/**`, (r) => r.fulfill({ status: 404, body: '' }));
    const fixture = await fixtureFor(st);
    await routeToService(context, fixture);
    const html = await distHtml();
    await context.route(`${BASE}/online`, (r) => r.fulfill({ contentType: 'text/html', body: html }));
    await page.goto(`${BASE}/online`);
    await page.locator('nav[aria-label="オンラインの画面"]').first().waitFor({ timeout: 60000 });
  } else if (st.kind === 'solo') {
    await page.goto(`${await soloBase()}/`);
  } else {
    throw new Error(`知らない起動: ${startSpec}`);
  }
  await page.waitForTimeout(800);
}

// 一人用の配布物（dist/index.html）を配る vite preview。1回だけ立てて、終わりに止める
// （行ごとに立て直すと、前のが止まりきる前に同じポートで立てようとして落ちる）
let soloPreview = null;
async function soloBase() {
  const { startPreview, BASE: SOLO } = await import('../sim-harness/lib/singleplayer.mjs');
  soloPreview ??= startPreview();
  await soloPreview;
  return SOLO;
}
const stopSolo = async () => soloPreview && (await soloPreview.catch(() => () => {}))();

// ---------- 入力 ----------
function target(page, step) {
  const [verb, ...rest] = step.split(':');
  const arg = rest.join(':');
  if (verb === 'nav') return page.locator('nav.online-page-nav').getByRole('button', { name: arg, exact: true }).first();
  if (verb === 'tap' || verb === 'scroll') return page.locator(arg).first();
  if (verb === 'click' || verb === 'hover') {
    const [name, scope] = arg.split('@');
    const root = scope ? page.locator(scope).first() : page;
    return root.getByRole('button', { name }).or(root.getByRole('link', { name })).or(root.getByRole('tab', { name })).first();
  }
  return null;
}

// 隅に描く「いま押している物」。`click:<名前>|<見せる言葉>` で言い換えられる（名前が読み上げ用の長い文のとき）
const label = (step) => {
  const [body, shown] = step.split('|');
  const [verb, ...rest] = body.split(':');
  const arg = shown ?? rest.join(':').split('@')[0];
  return (
    {
      nav: `クリック「${arg}」`,
      click: `クリック「${arg}」`,
      tap: 'クリック',
      hover: `マウスを乗せる「${arg}」`,
      key: `キー ${arg}`,
    }[verb] ?? null
  );
};

async function runStep(page, full, onBefore) {
  const step = full.split('|')[0];
  const [verb, ...rest] = step.split(':');
  const arg = rest.join(':');
  if (verb === 'wait') return page.waitForTimeout(Number(arg));
  if (verb === 'see') return page.getByText(arg).first().waitFor({ timeout: 30000 });
  if (verb === 'hold' || verb === 'frames' || verb === 'rec') return;
  if (verb === 'key') {
    await onBefore?.(null);
    await page.keyboard.press(arg);
    return page.waitForTimeout(400);
  }
  const t = target(page, step);
  if (!t) throw new Error(`知らない入力: ${step}`);
  await t.waitFor({ timeout: 30000 });
  await t.scrollIntoViewIfNeeded();
  if (verb === 'scroll') return page.waitForTimeout(300);
  await onBefore?.(await t.boundingBox());
  if (verb === 'hover') await t.hover();
  else await t.click();
  await page.waitForTimeout(600);
}

// 動き（カードが浮かび上がる・小窓が出る）が終わるまで待つ。⚠ 撮るときは animations: 'disabled' で動きを
// 最後まで進めるが、枠と切り抜きの位置はその前に測るので、動きの途中の位置になって枠がずれていた（監査24）。
// 終わらない動き（回り続ける印）は待たない。長くても3秒で先へ進む
async function settle(page) {
  await page.evaluate(() =>
    Promise.race([
      Promise.all(
        document
          .getAnimations()
          .filter((a) => a.effect?.getTiming?.().iterations !== Infinity)
          .map((a) => a.finished.catch(() => {})),
      ),
      new Promise((r) => setTimeout(r, 3000)),
    ]),
  );
}

// ---------- 枠・入力の印を画面に描く（撮ったら消す） ----------
async function resolveRect(page, where) {
  if (where.startsWith('cssall:')) {
    // 当たる要素をぜんぶ囲む1つの枠（左メニューのまとまり全部、など）
    // ⚠ locator.all() は出るのを待たないので、先に1つ目を待つ（描くのが遅いと「場所が見つからない」で落ちた。監査24）
    await page.locator(where.slice(7)).first().waitFor({ timeout: 30000 });
    const boxes = (await Promise.all((await page.locator(where.slice(7)).all()).map((l) => l.boundingBox()))).filter(Boolean);
    if (!boxes.length) throw new Error(`場所が見つからない: ${where}`);
    const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y));
    return {
      x, y,
      width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
      height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
    };
  }
  if (where.startsWith('css:')) {
    const sel = where.slice(4);
    const box = await page.locator(sel).first().boundingBox().catch(() => null);
    if (!box) throw new Error(`場所が見つからない: ${where}`);
    return box;
  }
  const nums = where.split(',').map(Number);
  if (nums.length !== 4 || !nums.every(Number.isFinite)) throw new Error(`場所の書き方が違う: ${where}（css:・cssall:・x,y,w,h）`);
  const [x, y, width, height] = nums;
  return { x, y, width, height };
}

// 枠・切り抜きの左上が画面の外なら止める（撮った絵に枠が写らないまま ✓ にしない）。
// 下や右へのはみ出しは、画面の端で切れて見えるので許す
async function onScreen(page, where) {
  const r = await resolveRect(page, where);
  const { width, height } = page.viewportSize();
  if (r.x < -1 || r.y < -1 || r.x >= width || r.y >= height || r.width <= 0 || r.height <= 0)
    throw new Error(`画面の外: ${where}（${Math.round(r.x)},${Math.round(r.y)}。scroll: で見える所へ動かすか、起動の h を大きく）`);
  return r;
}

async function drawOverlay(page, { marks = [], input = null }) {
  await page.evaluate(
    ({ marks, input }) => {
      const layer = document.createElement('div');
      layer.id = 'doc-shot-overlay';
      Object.assign(layer.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: 2147483647 });
      for (const m of marks) {
        const box = document.createElement('div');
        Object.assign(box.style, {
          position: 'fixed', left: `${m.x - 3}px`, top: `${m.y - 3}px`, width: `${m.width + 6}px`, height: `${m.height + 6}px`,
          border: '3px solid #e00', borderRadius: '4px', boxSizing: 'border-box',
        });
        const no = document.createElement('div');
        no.textContent = m.no;
        // 番号は枠の左の外に置く（中の見出しを隠さない）。左に余地が無ければ上の外、それも無ければ内側
        const left = m.x >= 30 ? m.x - 30 : Math.max(0, m.x);
        const top = m.x >= 30 ? Math.max(0, m.y - 3) : m.y >= 28 ? m.y - 28 : m.y;
        Object.assign(no.style, {
          position: 'fixed', left: `${left}px`, top: `${top}px`, minWidth: '22px', height: '22px', padding: '0 4px',
          background: '#e00', color: '#fff', font: 'bold 14px/22px sans-serif', textAlign: 'center', borderRadius: '11px',
          boxShadow: '0 0 0 2px #fff',
        });
        layer.append(box, no);
      }
      if (input) {
        if (input.box) {
          const r = 18, cx = input.box.x + input.box.width / 2, cy = input.box.y + input.box.height / 2;
          const dot = document.createElement('div');
          Object.assign(dot.style, {
            position: 'fixed', left: `${cx - r}px`, top: `${cy - r}px`, width: `${r * 2}px`, height: `${r * 2}px`,
            borderRadius: '50%', border: '4px solid #e00', background: 'rgba(255,0,0,.25)', boxSizing: 'border-box',
          });
          layer.append(dot);
        }
        if (input.text) {
          const tag = document.createElement('div');
          tag.textContent = `▶ ${input.text}`;
          Object.assign(tag.style, {
            position: 'fixed', right: `${input.right}px`, bottom: `${input.bottom}px`, padding: '6px 10px',
            background: 'rgba(0,0,0,.8)', color: '#fff', font: 'bold 15px/1.2 sans-serif', borderRadius: '6px',
          });
          layer.append(tag);
        }
      }
      // ⚠ 開いた小窓（<dialog> の showModal）は一番上の層に出るので、body に置いた枠は下に隠れる。
      //    小窓が開いていればその中に置く
      const modal = [...document.querySelectorAll('dialog[open]')].pop();
      (modal ?? document.body).append(layer);
    },
    { marks, input },
  );
}
const clearOverlay = (page) => page.evaluate(() => document.getElementById('doc-shot-overlay')?.remove());

async function clipOf(page, crop, st) {
  if (!crop) return { x: 0, y: 0, width: st.width, height: st.height };
  const m = crop.match(/^(.*?)(?:\s*\+(\d+))?$/);
  const pad = Number(m[2] ?? 0);
  const r = await onScreen(page, m[1].trim());
  const x = Math.max(0, r.x - pad), y = Math.max(0, r.y - pad);
  return {
    x, y,
    width: Math.min(st.width - x, r.width + pad * 2 + (r.x - pad < 0 ? r.x - pad : 0)),
    height: Math.min(st.height - y, r.height + pad * 2 + (r.y - pad < 0 ? r.y - pad : 0)),
  };
}

// ---------- GIF（画面の側で描いて符号にする。追加の部品を入れない） ----------
async function encodeGif(page, pngs, delays) {
  const b64 = await page.evaluate(
    async ({ frames, delays }) => {
      const imgs = await Promise.all(
        frames.map((src) => new Promise((ok, ng) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ng(new Error('コマの絵が読めない')); i.src = src; })),
      );
      const w = imgs[0].width, h = imgs[0].height;
      const cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      const cx = cv.getContext('2d');
      const datas = imgs.map((img) => { cx.clearRect(0, 0, w, h); cx.drawImage(img, 0, 0); return cx.getImageData(0, 0, w, h).data; });
      // 色の表: 15bit にまとめて多い順に 256 色
      const count = new Uint32Array(32768);
      const key = (d, i) => ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3);
      for (const d of datas) for (let i = 0; i < d.length; i += 4) count[key(d, i)]++;
      const keys = [...count.keys()].filter((k) => count[k]).sort((a, b) => count[b] - count[a]).slice(0, 256);
      const pal = keys.map((k) => [((k >> 10) & 31) * 8 + 4, ((k >> 5) & 31) * 8 + 4, (k & 31) * 8 + 4]);
      while (pal.length < 256) pal.push([0, 0, 0]);
      const near = new Int16Array(32768).fill(-1);
      const nearest = (k) => {
        if (near[k] >= 0) return near[k];
        const r = ((k >> 10) & 31) * 8 + 4, g = ((k >> 5) & 31) * 8 + 4, b = (k & 31) * 8 + 4;
        let best = 0, bd = Infinity;
        for (let j = 0; j < pal.length; j++) {
          const d = (pal[j][0] - r) ** 2 + (pal[j][1] - g) ** 2 + (pal[j][2] - b) ** 2;
          if (d < bd) { bd = d; best = j; }
        }
        return (near[k] = best);
      };
      const out = [];
      const bytes = (...b) => out.push(...b);
      const word = (v) => bytes(v & 255, (v >> 8) & 255);
      bytes(...[...'GIF89a'].map((c) => c.charCodeAt(0)));
      word(w); word(h); bytes(0xf7, 0, 0);
      for (const c of pal) bytes(...c);
      bytes(0x21, 0xff, 11, ...[...'NETSCAPE2.0'].map((c) => c.charCodeAt(0)), 3, 1, 0, 0, 0);
      datas.forEach((d, f) => {
        bytes(0x21, 0xf9, 4, 0); word(Math.round(delays[f] / 10)); bytes(0, 0);
        bytes(0x2c); word(0); word(0); word(w); word(h); bytes(0);
        const idx = new Uint8Array(w * h);
        for (let i = 0, p = 0; i < d.length; i += 4, p++) idx[p] = nearest(key(d, i));
        // LZW（最小の符号長 8）
        const min = 8, clear = 256, end = 257;
        bytes(min);
        const sub = [];
        let acc = 0, nbits = 0, size = min + 1, next = 258;
        let dict = new Map();
        const emit = (code) => {
          acc |= code << nbits; nbits += size;
          while (nbits >= 8) { sub.push(acc & 255); acc >>>= 8; nbits -= 8; }
        };
        emit(clear);
        let cur = idx[0];
        for (let p = 1; p < idx.length; p++) {
          const k = idx[p];
          const id = cur * 256 + k;
          const hit = dict.get(id);
          if (hit !== undefined) { cur = hit; continue; }
          emit(cur);
          if (next < 4096) {
            dict.set(id, next++);
            if (next > 1 << size && size < 12) size++;
          } else {
            emit(clear); dict = new Map(); size = min + 1; next = 258;
          }
          cur = k;
        }
        emit(cur); emit(end);
        if (nbits > 0) sub.push(acc & 255);
        for (let i = 0; i < sub.length; i += 255) { const part = sub.slice(i, i + 255); bytes(part.length, ...part); }
        bytes(0);
      });
      bytes(0x3b);
      let s = '';
      for (let i = 0; i < out.length; i += 8192) s += String.fromCharCode(...out.slice(i, i + 8192));
      return btoa(s);
    },
    { frames: pngs.map((b) => `data:image/png;base64,${b.toString('base64')}`), delays },
  );
  return Buffer.from(b64, 'base64');
}

// ---------- 1行を撮る ----------
async function shoot(browser, row, marksOf) {
  const { page, st, close } = await open(browser, row.start);
  try {
    const steps = parseSteps(row.steps);
    const file = join(IMAGES, row.file);
    await mkdir(dirname(file), { recursive: true });
    if (!row.file.endsWith('.gif')) {
      for (const s of steps) await runStep(page, s);
      await page.waitForTimeout(400);
      await settle(page);
      const clip = await clipOf(page, row.crop, st);
      const marks = [];
      for (const m of marksOf(row.file)) marks.push({ no: m.no, ...(await onScreen(page, m.where)) });
      await drawOverlay(page, { marks });
      await page.screenshot({ path: file, clip });
      await clearOverlay(page);
      return;
    }
    // GIF: 入力の前（印つき）と後でコマを撮る。`rec` より前の入力は撮らない（そこまでは支度）
    const frames = [], delays = [];
    const recAt = steps.indexOf('rec');
    for (const s of steps.slice(0, Math.max(0, recAt))) await runStep(page, s);
    steps.splice(0, recAt + 1);
    await page.waitForTimeout(300);
    await settle(page);
    const clip0 = await clipOf(page, row.crop, st);
    const grab = async (ms, input = null) => {
      if (input) {
        const right = Math.max(8, st.width - (clip0.x + clip0.width) + 8);
        const bottom = Math.max(8, st.height - (clip0.y + clip0.height) + 8);
        await drawOverlay(page, { input: { ...input, right, bottom } });
      }
      frames.push(await page.screenshot({ clip: clip0 }));
      delays.push(ms);
      if (input) await clearOverlay(page);
    };
    await grab(1200);
    for (const s of steps) {
      if (s.startsWith('hold:')) { await grab(700 * Number(s.slice(5))); continue; }
      if (s.startsWith('frames:')) {
        // 動き（動きで見る など）を一定間隔のコマで撮る
        const [n, ms] = s.slice(7).split(':').map(Number);
        for (let i = 0; i < n; i++) { await page.waitForTimeout(ms); await grab(ms); }
        continue;
      }
      const text = label(s);
      await runStep(page, s, text ? (box) => grab(900, { box, text }) : null);
      if (text) await grab(1100);
    }
    await grab(1600);
    await writeFile(file, await encodeGif(page, frames, delays));
  } finally {
    await close();
  }
}

// ---------- 一定間隔で撮って一覧にする ----------
async function survey(browser, startOrName, rows, { steps, every, count }) {
  const row = rows.find((r) => r.name === startOrName);
  const start = row ? row.start : startOrName;
  const allSteps = [...parseSteps(row?.steps), ...parseSteps(steps)];
  const { page, st, close } = await open(browser, start);
  const name = (row?.name ?? start).replace(/[^\w-]/g, '_');
  const dir = join(SURVEY, name);
  await mkdir(dir, { recursive: true });
  const shots = [];
  try {
    const take = async (caption) => {
      const n = String(shots.length).padStart(2, '0');
      const png = await page.screenshot();
      await writeFile(join(dir, `${n}.png`), png);
      shots.push({ caption: `${n} ${caption}`, src: `data:image/png;base64,${png.toString('base64')}` });
    };
    await take('開いた所');
    for (const s of allSteps) {
      await runStep(page, s);
      await take(s);
    }
    for (let i = 1; i <= count; i++) {
      await page.waitForTimeout(every);
      await take(`+${i * every}ms`);
    }
    // 一覧の絵（4列）
    const sheet = await page.context().newPage();
    const tw = 320, th = Math.round((st.height / st.width) * tw);
    await sheet.setViewportSize({ width: tw * 4 + 50, height: 400 });
    await sheet.setContent(
      `<body style="margin:10px;font:12px sans-serif;background:#eee"><div style="display:grid;grid-template-columns:repeat(4,${tw}px);gap:10px">${shots
        .map((s) => `<figure style="margin:0"><img src="${s.src}" style="width:${tw}px;height:${th}px;object-fit:cover;object-position:top;border:1px solid #999"><figcaption>${s.caption.replace(/</g, '&lt;')}</figcaption></figure>`)
        .join('')}</div></body>`,
    );
    await sheet.screenshot({ path: join(SURVEY, `${name}.png`), fullPage: true });
    console.log(`一覧: ${join(SURVEY, `${name}.png`)}（1枚ずつは ${dir}/）`);
  } finally {
    await close();
  }
}

// ---------- 入口 ----------
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const rows = await readTsv(join(DOC, 'screens.tsv'));
const marks = existsSync(join(DOC, 'marks.tsv')) ? await readTsv(join(DOC, 'marks.tsv')) : [];
const marksOf = (file) => marks.filter((m) => m.file === file);

if (argv.includes('--list')) {
  for (const r of rows) console.log(`${r.name}\t${r.start}\t${r.file}`);
  process.exit(0);
}
const browser = await launchBrowser();
try {
  if (argv.includes('--survey')) {
    await survey(browser, opt('--survey'), rows, {
      steps: opt('--steps', ''),
      every: Number(opt('--every', 500)),
      count: Number(opt('--count', 8)),
    });
  } else {
    const names = argv.filter((a) => !a.startsWith('--'));
    const pick = names.length ? rows.filter((r) => names.includes(r.name)) : rows;
    const unknown = names.filter((n) => !rows.some((r) => r.name === n));
    if (unknown.length) throw new Error(`screens.tsv に無い名前: ${unknown.join(', ')}`);
    // 表の中で、どの絵にも当たらない枠（ファイル名の書き違い）を知らせる
    const orphan = [...new Set(marks.map((m) => m.file))].filter((f) => !rows.some((r) => r.file === f));
    if (orphan.length) throw new Error(`marks.tsv の絵が screens.tsv に無い: ${orphan.join(', ')}`);
    // 1枚が撮れなくても残りは撮る（終わりにまとめて知らせ、終了コード1）
    const failed = [];
    for (const r of pick) {
      const t = Date.now();
      try {
        await shoot(browser, r, marksOf);
        console.log(`✓ ${r.name} → images/${r.file}（${((Date.now() - t) / 1000).toFixed(1)}秒）`);
      } catch (e) {
        failed.push(r.name);
        console.log(`✗ ${r.name}: ${e.message.split('\n')[0]}`);
      }
    }
    if (failed.length) {
      console.log(`撮れなかった: ${failed.join(', ')}（画面の文言や形が変わったら screens.tsv・marks.tsv を直す）`);
      process.exitCode = 1;
    }
  }
} finally {
  await browser.close();
  await stopSolo();
}
