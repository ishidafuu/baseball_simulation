// ============================================================
// 画面検査のブラウザの起動と、オンラインの配布HTML（dist/online.html）の読み込み。
//
// - ブラウザは Playwright のものを使う。別のものを使うときは
//   `PLAYWRIGHT_CHROME_CHANNEL`（chrome など、入っている Chrome の版）か
//   `PW_CHROMIUM`（実行ファイルの場所）を指定する。
// ⚠ 検査ごとに起動の書き方を写さない。以前は写しのうち2本が環境変数を見ておらず、
//    手元で版の合わないブラウザしか無いときにその2本だけ起動できなかった。
// ============================================================
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

/** 新しい見た目が開いたときに読むファイル（字 `public/fonts/`・ロゴの絵 `public/look/`） */
const LOOK_ASSET = /^\/(fonts\/[^/]+\.woff2|look\/[^/]+\.(json|txt))$/;

async function serveLookAsset(route) {
  const { pathname } = new URL(route.request().url());
  try {
    const body = await readFile(new URL(`../../../public${pathname}`, import.meta.url));
    return route.fulfill({ contentType: pathname.endsWith('.woff2') ? 'font/woff2' : 'application/json', body });
  } catch {
    return route.fulfill({ status: 404, body: '' });
  }
}

/**
 * ブラウザを開く（既定は画面なし）。`PLAYWRIGHT_CHROME_CHANNEL` と `PW_CHROMIUM` を見る。
 *
 * ⚠ オンラインはいつも新しい見た目（2026-11-29 に入／切をやめた）なので、開くと字とロゴの絵を読む。
 *    通信を全部 `…/**` で受けて「知らない action は落とす」検査が多いので、**`/**` で受ける道に
 *    限って**、字と絵の読み込みだけ先に `public/` から返す（検査の側を1本ずつ直さない）。
 *    字やロゴの絵を自分で数える検査（`online-look-ui-check` など）は `/fonts/*.woff2` のように
 *    道を名指しで受けるので、そちらは手を出さない。
 */
export async function launchBrowser({ headless = true } = {}) {
  const options = { headless };
  if (process.env.PLAYWRIGHT_CHROME_CHANNEL) options.channel = process.env.PLAYWRIGHT_CHROME_CHANNEL;
  if (process.env.PW_CHROMIUM) options.executablePath = process.env.PW_CHROMIUM;
  const browser = await chromium.launch(options);
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (...args) => {
    const context = await newContext(...args);
    settleShots(context);
    const route = context.route.bind(context);
    context.route = (url, handler, routeOptions) =>
      typeof url === 'string' && url.endsWith('/**')
        ? route(
            url,
            (r, request) => (LOOK_ASSET.test(new URL(r.request().url()).pathname) ? serveLookAsset(r) : handler(r, request)),
            routeOptions,
          )
        : route(url, handler, routeOptions);
    return context;
  };
  // ⚠ `browser.newPage()` も中で上の `browser.newContext` を通るので、写真の待ちはそこで付く
  return browser;
}

/**
 * 画面写真は、動き（ページを開いたときにカードが浮かび上がる・並べ替えで行が滑る など）を
 * **終わった形まで進めてから**撮る（Playwright の `animations: 'disabled'` を既定にする）。
 * ⚠ 毎晩の見回りで、開いた直後に撮った写真が「ホーム全体に白い膜」「行が重なる」
 *    「試合成績の投手の行が空」に見えた（2026-12-03〜05）。どれも浮かび上がる途中の
 *    半透明を撮っただけで、画面の不具合ではなかった。検査の側で1本ずつ待たない。
 */
function settleShot(page) {
  const screenshot = page.screenshot.bind(page);
  page.screenshot = (options = {}) => screenshot({ animations: 'disabled', ...options });
  // 部分の写真（`locator.screenshot`。打席速報・動きで見るの写真）も同じにする。Locator の形は1つなので一度だけ
  const proto = Object.getPrototypeOf(page.locator('body'));
  if (!proto.__settled) {
    const shot = proto.screenshot;
    proto.screenshot = function (options = {}) {
      return shot.call(this, { animations: 'disabled', ...options });
    };
    proto.__settled = true;
  }
}

function settleShots(context) {
  for (const page of context.pages()) settleShot(page);
  context.on('page', settleShot);
}

/**
 * オンラインの配布HTML（先に `npm run build`）の中身。
 * ⚠ 一人用は別の `dist/index.html`（一人用の検査は `lib/singleplayer.mjs` が開く）。
 *    オンラインの検査は `/online` へこれを返す（本番の vercel.json の rewrites と同じ）
 */
export function distHtml() {
  return readFile(new URL('../../../dist/online.html', import.meta.url), 'utf8');
}
