// 「動きで見る」の画面を PC とスマホの幅で撮る（見た目を直す前と後を並べるため。検査ではない）。
//   npm run build && node tools/sim-harness/online-motion-shots.mjs <出す所> [名前の頭]
// 撮るもの: 投球の前（打者の紹介）・結果のあと（結果の帯と流れ）・打った直後・走っている所・小窓全体・試合終了（最後の打席）。
// ⚠ オンラインの配布HTML（dist/online.html）を開く（`online-look-ui-check` と同じ作り。サーバー不要）
import { mkdir, readFile } from 'node:fs/promises';
import { launchBrowser, distHtml } from './lib/browser.mjs';
import { seasonService, routeToService } from './lib/serviceRoute.mjs';

const out = process.argv[2] || 'motion-shots';
const prefix = process.argv[3] || 'motion';
await mkdir(out, { recursive: true });
const html = await distHtml();
const base = 'http://localhost:3000';
const browser = await launchBrowser();

async function open(contextOptions) {
  const fixture = await seasonService({ days: 6 });
  const context = await browser.newContext(contextOptions);
  await routeToService(context, fixture);
  await context.route(`${base}/online`, (route) => route.fulfill({ contentType: 'text/html', body: html }));
  await context.route(`${base}/fonts/*.woff2`, async (route) =>
    route.fulfill({ contentType: 'font/woff2', body: await readFile(new URL(`../../public/fonts/${new URL(route.request().url()).pathname.split('/').pop()}`, import.meta.url)) }),
  );
  await context.route(`${base}/look/logo-icons.json`, async (route) =>
    route.fulfill({ contentType: 'application/json', body: await readFile(new URL('../../public/look/logo-icons.json', import.meta.url)) }),
  );
  const p = await context.newPage();
  await p.goto(`${base}/online`);
  await p.locator('.online.online-look').waitFor();
  return { p, context };
}

for (const [name, options] of [
  ['pc', { viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 }],
  ['sp', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }],
]) {
  const { p, context } = await open(options);
  // PC はホームの試合の札、スマホは「試合」の結果から開く
  if (name === 'pc') await p.locator('.online-slot-record').first().click();
  else {
    await p.getByRole('button', { name: '試合', exact: true }).first().click();
    await p.getByRole('button', { name: /の試合成績$/ }).first().click();
  }
  await p.getByRole('button', { name: '動きで見る' }).click();
  const motion = p.locator('.online-live[data-motion]');
  await motion.waitFor();
  await motion.locator('canvas.online-motion-canvas').waitFor();
  await p.waitForTimeout(1300);
  // 2つ目の打席（打者の紹介と、前の打席の流れが出る）
  await motion.getByRole('button', { name: '次の打席 ▶' }).click();
  await p.waitForTimeout(700);
  await motion.screenshot({ path: `${out}/${prefix}-${name}-before-pitch.png` });
  await p.locator('.online-live-telop:not([data-wait])').waitFor({ timeout: 20000 });
  await p.waitForTimeout(400);
  await motion.screenshot({ path: `${out}/${prefix}-${name}-result.png` });
  // 打った後に走っている所（走者の背中・背番号を見る）。もう一度流して、打った少し後で撮る
  await motion.getByRole('button', { name: /もう一度/ }).click();
  // 打った直後（球の見え方）
  await p.waitForTimeout(1480);
  await motion.locator('canvas.online-motion-canvas').screenshot({ path: `${out}/${prefix}-${name}-contact.png` });
  await p.waitForTimeout(820);
  await motion.locator('canvas.online-motion-canvas').screenshot({ path: `${out}/${prefix}-${name}-running.png` });
  await p.locator('.online-live-telop:not([data-wait])').waitFor({ timeout: 20000 });
  // 小窓全体（PC の下の余白を見る）
  await p.screenshot({ path: `${out}/${prefix}-${name}-page.png` });
  // 最後の打席（試合終了のまとめ）
  const next = motion.getByRole('button', { name: '次の打席 ▶' });
  for (let i = 0; i < 200 && (await next.isEnabled()); i++) await next.click();
  await p.locator('[data-testid="live-final"]').waitFor({ timeout: 30000 });
  await p.waitForTimeout(600);
  await motion.screenshot({ path: `${out}/${prefix}-${name}-final.png` });
  await context.close();
}
await browser.close();
console.log(`撮った: ${out}`);
